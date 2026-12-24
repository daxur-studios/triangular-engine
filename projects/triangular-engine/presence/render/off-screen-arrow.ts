import { MathUtils, Vector3, type Camera, type Vector3Tuple } from 'three';

const EDGE_MARGIN_PX = 56;
const viewPoint = new Vector3();
const screenPoint = new Vector3();

export interface IOffScreenArrow {
  /** Pixels from the top left of the view. */
  readonly x: number;
  readonly y: number;
  /** Clockwise from pointing right. */
  readonly degrees: number;
}

/** Where to draw an arrow towards `target`, or undefined while it is in the picture. */
export function offScreenArrow(target: Readonly<Vector3Tuple>, camera: Camera, width: number, height: number): IOffScreenArrow | undefined {
  viewPoint.set(...target).applyMatrix4(camera.matrixWorldInverse);
  screenPoint.copy(viewPoint).applyMatrix4(camera.projectionMatrix);
  const inFront = viewPoint.z < 0;
  if (inFront && Math.abs(screenPoint.x) < 1 && Math.abs(screenPoint.y) < 1) return undefined;
  // The sideways direction in camera space stays right even when the target is behind the camera.
  const right = viewPoint.x;
  const down = -viewPoint.y || Number.EPSILON;
  const reach = Math.min(
    Math.max(width / 2 - EDGE_MARGIN_PX, 0) / Math.abs(right || Number.EPSILON),
    Math.max(height / 2 - EDGE_MARGIN_PX, 0) / Math.abs(down),
  );
  return { x: width / 2 + right * reach, y: height / 2 + down * reach, degrees: Math.atan2(down, right) * MathUtils.RAD2DEG };
}
