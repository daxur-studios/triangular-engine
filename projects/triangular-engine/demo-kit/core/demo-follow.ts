import type { Vector3Tuple } from 'three';
import type { DemoCameraFrame } from './demo-camera-frame';
import { chooseDemoAngle } from './demo-visibility';

/** Y-up orbit about the subject. Zero yaw is +Z, positive yaw turns towards +X. */
export interface IDemoFollowView<T extends string> {
  readonly angle: T;
  readonly yawDeg: number;
  readonly distanceM: number;
  /** Defaults to the preferred elevation. */
  readonly elevationDeg?: number;
}

export interface IDemoFollowOptions {
  /** Default 20 degrees above horizontal. */
  readonly preferredElevationDeg?: number;
  /** Cap on every candidate, including the preferred view. Default 45 degrees. */
  readonly maxElevationDeg?: number;
  /** Continuous obstruction in simulation seconds before changing. Default 1. */
  readonly toleranceS?: number;
  /** Continuous clear time before moving back up the preference list. Default 2. */
  readonly returnAfterS?: number;
  /** Minimum simulation seconds between automatic changes. Default 3. */
  readonly minimumShotS?: number;
  /** Disable automatic returns while the current view is clear. Default true. */
  readonly autoReturn?: boolean;
}

/**
 * One instance per live shot. Order orbits from preferred to last resort.
 * Call update after moving the actors, skipping frames during a glide.
 * Use offsetM with the current aim even while gliding. The host owns the lens,
 * clipping checks and interpolation. Reset on a new shot or a discontinuity.
 */
export class DemoFollowCamera<T extends string> {
  private readonly angles: [T, ...T[]];
  private readonly offsets = new Map<T, Vector3Tuple>();
  private readonly clearSince = new Map<T, number>();
  private readonly options: Required<IDemoFollowOptions>;
  private active: T;
  private previousTime?: number;
  private blockedSince?: number;
  private switchedAt = -Infinity;

  constructor(views: readonly [IDemoFollowView<T>, ...IDemoFollowView<T>[]], options: IDemoFollowOptions = {}) {
    this.options = {
      preferredElevationDeg: options.preferredElevationDeg ?? 20,
      maxElevationDeg: options.maxElevationDeg ?? 45,
      toleranceS: options.toleranceS ?? 1,
      returnAfterS: options.returnAfterS ?? 2,
      minimumShotS: options.minimumShotS ?? 3,
      autoReturn: options.autoReturn ?? true,
    };
    const { preferredElevationDeg, maxElevationDeg, toleranceS, returnAfterS, minimumShotS } = this.options;
    if (![toleranceS, returnAfterS, minimumShotS].every(n => Number.isFinite(n) && n >= 0))
      throw new RangeError('Follow timings must be finite and non-negative');
    if (!(maxElevationDeg >= 0 && maxElevationDeg <= 90)) throw new RangeError('Invalid maximum elevation');
    this.active = views[0].angle;
    this.angles = [this.active];
    for (const view of views) {
      const { angle, yawDeg, distanceM, elevationDeg = preferredElevationDeg } = view;
      if (!angle || this.offsets.has(angle)) throw new RangeError('Follow angles must be named and unique');
      if (![yawDeg, distanceM, elevationDeg].every(Number.isFinite) || distanceM <= 0 ||
          elevationDeg < -90 || elevationDeg > 90) throw new RangeError('Invalid follow orbit');
      const pitch = Math.min(elevationDeg, maxElevationDeg) * Math.PI / 180;
      const yaw = yawDeg * Math.PI / 180;
      const radius = distanceM * Math.cos(pitch);
      if (this.offsets.size) this.angles.push(angle);
      this.offsets.set(angle, [radius * Math.sin(yaw), distanceM * Math.sin(pitch), radius * Math.cos(yaw)]);
    }
  }

  get angle(): T { return this.active; }

  /** Displacement from aim. Pass the current surface frame for world-space sight lines and placement. */
  offsetM(angle: T = this.active, frame?: DemoCameraFrame): Readonly<Vector3Tuple> {
    const offset = this.offsets.get(angle);
    if (!offset) throw new RangeError('Unknown follow angle');
    return frame ? frame.direction(offset) : offset;
  }

  /** Restore an angle on a snapshot, or start with fresh framing on the next update. */
  reset(angle?: T): void {
    if (angle !== undefined && !this.offsets.has(angle)) throw new RangeError('Unknown follow angle');
    this.active = angle ?? this.angles[0];
    this.previousTime = angle === undefined ? undefined : -Infinity;
    this.switchedAt = -Infinity;
    this.blockedSince = undefined;
    this.clearSince.clear();
  }

  /** Score 0 (hidden) to 1 (fully clear). Pass simulation seconds, including while paused. */
  update(timeS: number, visibility: (angle: T) => number): { angle: T; transition: 'hold' | 'cut' | 'glide' } {
    if (!Number.isFinite(timeS)) throw new RangeError('Expected finite simulation time');
    if (this.previousTime !== undefined && timeS < this.previousTime) this.reset();
    const initial = this.previousTime === undefined;
    this.previousTime = timeS;
    const { toleranceS, minimumShotS, autoReturn, returnAfterS } = this.options;
    const score = (angle: T) => {
      const value = visibility(angle);
      if (!(value >= 0 && value <= 1)) throw new RangeError('Expected visibility between zero and one');
      return value;
    };
    const current = this.active;
    const baseline = score(current);
    let next = current;
    // A small epsilon keeps fixed simulation steps on their exact boundary.
    const elapsed = (since: number, duration: number) => timeS - since + 1e-9 >= duration;
    const ready = elapsed(this.switchedAt, minimumShotS);
    if (baseline === 1) {
      this.blockedSince = undefined;
    } else {
      this.blockedSince ??= timeS;
      if (initial || (ready && elapsed(this.blockedSince, toleranceS))) {
        next = chooseDemoAngle(this.angles, current, a => a === current ? baseline : score(a)).angle;
      }
    }
    // A lower alternative can become usable before the preferred one does.
    if (autoReturn && next === current && current !== this.angles[0]) {
      let firstClear: T | undefined;
      for (const angle of this.angles) {
        if (angle === current) break;
        if (score(angle) < 1) {
          this.clearSince.delete(angle);
          continue;
        }
        const since = this.clearSince.get(angle) ?? timeS;
        this.clearSince.set(angle, since);
        firstClear ??= angle;
        // Don't start a detour just before the preferred view is ready.
        if (angle === firstClear && ready && elapsed(since, returnAfterS)) next = angle;
      }
    }
    if (current === next) return { angle: current, transition: 'hold' };
    this.active = next;
    // Initial framing is the start of the shot, not an automatic change.
    if (!initial) this.switchedAt = timeS;
    this.clearSince.clear();
    this.blockedSince = undefined;
    return { angle: next, transition: initial || baseline === 0 ? 'cut' : 'glide' };
  }
}
