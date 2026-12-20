import { Vector3, type Vector3Tuple } from 'three';
import { DemoCameraFrame } from './demo-camera-frame';

/** Camera modes a video recipe can ask for. `static` keeps a fixed spot and only turns to follow the subject. */
export type DemoCameraMode = 'static' | 'chase' | 'side' | 'free';

export interface IDemoCameraRequest {
  readonly mode: DemoCameraMode;
  /** Subject position in world metres. */
  readonly subjectM: Vector3Tuple;
  /** Subject velocity in world metres per second (chase and side use it for direction). */
  readonly velocityMps?: Vector3Tuple;
  /** World position of a `static` camera. Required for `static`. */
  readonly staticPositionM?: Vector3Tuple;
  /** Distance behind or beside the subject for `chase` and `side`. */
  readonly distanceM?: number;
  /** World up for the scene (surface normal for a planet). Defaults to +Y. */
  readonly up?: Vector3Tuple;
  /** Current surface orientation. Takes precedence over up and defines the bearing at rest. */
  readonly frame?: DemoCameraFrame;
  /**
   * Unit direction the `side` camera stands on, from an earlier frame. While it is given the camera keeps this side, so a
   * subject whose sideways velocity reverses does not swing the camera to its other side.
   */
  readonly sideAxis?: Vector3Tuple;
}

export interface IDemoCameraView {
  readonly positionM: Vector3Tuple;
  readonly targetM: Vector3Tuple;
  /** Screen up in the same frame as positionM. Set camera.up before aiming. */
  readonly up?: Vector3Tuple;
  /** The unit side direction a `side` camera stands on, to hand back as `sideAxis` next frame. Always set, so the side is chosen once, on the first frame. */
  readonly sideAxis?: Vector3Tuple;
  /** Vertical field of view that frames `framingM` around the subject, or undefined to leave it. */
  readonly fovDeg?: number;
}

const DEFAULT_FRAME = new DemoCameraFrame();
const DEFAULT_DISTANCE_M = 120;
const MIN_FOV_DEG = 0.5;
const MAX_FOV_DEG = 60;
/** Below this horizontal speed the sideways direction is noise, so the `side` camera takes an arbitrary side instead (and still keeps it). */
const MIN_SIDEWAYS_SPEED_MPS = 1;

/** Vertical field of view in degrees that makes `framingM` metres fill the frame height at `distanceM`. */
export function fovForFraming(framingM: number, distanceM: number): number {
  if (!(framingM > 0) || !(distanceM > 0)) return MAX_FOV_DEG;
  const deg = (2 * Math.atan(framingM / 2 / distanceM) * 180) / Math.PI;
  return Math.min(MAX_FOV_DEG, Math.max(MIN_FOV_DEG, deg));
}

function sub(a: Vector3Tuple, b: Vector3Tuple): Vector3Tuple { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function len(a: Vector3Tuple): number { return Math.hypot(a[0], a[1], a[2]); }
function cross(a: Vector3Tuple, b: Vector3Tuple): Vector3Tuple {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function scaleTo(a: Vector3Tuple, length: number): Vector3Tuple {
  const l = len(a) || 1;
  return [(a[0] / l) * length, (a[1] / l) * length, (a[2] / l) * length];
}

/**
 * Where the camera should be this frame. Pure: the host applies the result with its own camera API,
 * so floating origins and orbit-follow rigs stay the host's business.
 */
export function computeDemoCameraView(request: IDemoCameraRequest, framingM?: number): IDemoCameraView | undefined {
  const { mode, subjectM, velocityMps, staticPositionM } = request;
  const distanceM = request.distanceM ?? DEFAULT_DISTANCE_M;
  if (mode === 'free') return undefined;
  const frame = request.frame ?? (request.up ? new DemoCameraFrame().set(new Vector3(...request.up)) : DEFAULT_FRAME);
  const up = frame.direction([0, 1, 0]);
  const screenUp = (eye: Vector3Tuple): Vector3Tuple => {
    const back = new Vector3(...eye).sub(new Vector3(...subjectM)).normalize();
    const normal = new Vector3(...up);
    const vertical = normal.clone().projectOnPlane(back);
    if (vertical.lengthSq() < 1e-16) return frame.direction([0, 0, back.dot(normal) > 0 ? -1 : 1]);
    return vertical.normalize().toArray();
  };
  if (mode === 'static') {
    if (!staticPositionM) return undefined;
    const range = len(sub(subjectM, staticPositionM));
    return { positionM: staticPositionM, up: screenUp(staticPositionM), targetM: subjectM, fovDeg: framingM ? fovForFraming(framingM, range) : undefined };
  }
  const heading = velocityMps && len(velocityMps) > 1e-3 ? velocityMps : undefined;
  if (mode === 'chase') {
    const back = scaleTo(heading ?? (request.frame ? frame.direction([0, 0, -1]) : up), -distanceM);
    const positionM: Vector3Tuple = [subjectM[0] + back[0], subjectM[1] + back[1], subjectM[2] + back[2]];
    return { positionM, up: screenUp(positionM), targetM: subjectM, fovDeg: framingM ? fovForFraming(framingM, distanceM) : undefined };
  }
  // The sideways direction is the velocity's horizontal part turned a quarter round `up`; once chosen it stays, because that
  // part reverses whenever the subject steers back and the camera would flip 180 degrees with it.
  const raw = cross(heading ?? up, up);
  const moving = len(raw) >= MIN_SIDEWAYS_SPEED_MPS;
  const locked = request.sideAxis && new Vector3(...request.sideAxis).projectOnPlane(new Vector3(...up));
  const axis = locked && locked.lengthSq() > 1e-16 ? locked.normalize().toArray()
    : moving ? scaleTo(raw, 1) : frame.direction([0, 0, -1]);
  const side = scaleTo(axis, distanceM);
  return {
    positionM: [subjectM[0] + side[0], subjectM[1] + side[1], subjectM[2] + side[2]], targetM: subjectM,
    sideAxis: axis, up,
    fovDeg: framingM ? fovForFraming(framingM, distanceM) : undefined,
  };
}
