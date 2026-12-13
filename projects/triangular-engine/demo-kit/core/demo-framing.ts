import { MathUtils, Spherical, Vector3, WebGPUCoordinateSystem, type Box3, type Camera, type Matrix4, type Vector3Tuple } from 'three';
import type { IDemoCameraView } from './demo-camera';

/** World-space eye and aim. The host owns lens settings, timing and input. */
export type DemoCameraPose = Pick<IDemoCameraView, 'positionM' | 'targetM'>;

/**
 * Ease between two Y-up poses along the shorter yaw arc. Pass elapsed / duration
 * and recompute the destination each frame. When leaving a follow shot, supply
 * the subject's displacement since the start to carry the outgoing pose along.
 */
export function interpolateDemoCameraPose(
  from: DemoCameraPose, to: DemoCameraPose, progress: number, followDeltaM?: Vector3Tuple,
): DemoCameraPose {
  if (progress >= 1) return to;
  const mix = MathUtils.smoothstep(progress, 0, 1);
  const offset = (pose: DemoCameraPose) => new Spherical().setFromVector3(
    new Vector3(...pose.positionM).sub(new Vector3(...pose.targetM)),
  );
  const start = offset(from);
  const end = offset(to);
  const yaw = end.theta - start.theta;
  const aim = new Vector3(...from.targetM);
  if (followDeltaM) aim.add(new Vector3(...followDeltaM));
  aim.lerp(new Vector3(...to.targetM), mix);
  const eye = new Vector3().setFromSphericalCoords(
    MathUtils.lerp(start.radius, end.radius, mix),
    MathUtils.lerp(start.phi, end.phi, mix),
    start.theta + Math.atan2(Math.sin(yaw), Math.cos(yaw)) * mix,
  ).add(aim);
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
