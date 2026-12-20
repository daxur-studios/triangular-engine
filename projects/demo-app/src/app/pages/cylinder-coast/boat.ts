import {
  CommandBatch,
  Core,
  NO_SEGMENT,
  STEP_SECONDS,
  World,
  type FrameMotion,
} from '@daxur-studios/ribcage';
import { radius } from './habitat';

// Two surveyed launch sites on the same coast grid. The short river reach
// runs diagonally down the existing channel towards increasing axial X.
export const launches = {
  Lake: { x: 8000, s: -373, h: 0 },
  River: { x: 6000, s: 38, h: 0 },
};
export type Waterway = keyof typeof launches;
const angle = -0.69;
const forward = Math.cos(angle),
  around = Math.sin(angle);
export const reach = 68;
const width = 2.2,
  length = 4.8,
  depth = 0.78,
  draft = 0.22;
const mass = width * length * draft * 1000;

/** A rigid workboat with one sealed compartment. No motor, position
 * correction or ground. Only pressure and wetted drag support the hull. */
export class Boat {
  readonly world: World;
  readonly frame: FrameMotion;
  readonly origin;
  readonly heading = Math.PI / 2 - angle;
  positions: Float64Array;
  step = 0;
  x = 0;
  y = 0;
  z = 0;
  speed = 0;
  distance = 0;
  current = 0;
  waterTravel = 0;
  immersion = 0;
  flowing = true;
  get finished() {
    return this.distance >= reach;
  }
  constructor(
    core: Core,
    readonly scale: number,
    readonly waterway: Waterway,
  ) {
    this.origin = launches[waterway];
    const r = radius * scale;
    this.frame = {
      pivot: [0, r, 0],
      residual: [0, 0, 0],
      omega: [-Math.sqrt(9.81 / r), 0, 0],
      alpha: [0, 0, 0],
      cylinder: {
        axis: 'x',
        radius: r,
        bearing: 0,
        current: { east: 0, axial: 0, halfWidth: 12 },
      },
    };
    const b = new CommandBatch();
    b.setWater(0, 1000);
    b.setAir(0, 0, [0, 0, 0], 340);
    b.addSegment(NO_SEGMENT, 0, 0.01, 1e-5);
    b.addCompartment(width * length * depth);
    for (let i = 0; i < 8; i++) {
      const side = ((i & 1 ? 1 : -1) * width) / 2;
      const along = ((i & 4 ? 1 : -1) * length) / 2;
      const h = (i & 2 ? depth : 0) - draft + 0.002;
      b.addNode(
        along * forward + side * around,
        h,
        along * around - side * forward,
        4 / (mass * (i & 2 ? 0.28 : 0.72)),
        0.05,
      );
      b.setNodeSegment(i, 0);
    }
    for (const [a, c, d, e] of [
      [0, 4, 6, 2],
      [1, 3, 7, 5],
      [0, 1, 5, 4],
      [2, 6, 7, 3],
      [0, 2, 3, 1],
      [4, 5, 7, 6],
    ]) {
      b.addHullTri(a, c, d, 0);
      b.addHullTri(a, d, e, 0);
    }
    // Four immersed stations, each carrying a quarter of the bow area.
    for (const [e, i] of [0, 1, 4, 5].entries()) {
      b.addAeroElement(1, [(width * draft) / 4, 1, 0, (width * length) / 4, 0]);
      b.addAeroNode(e, i, 1);
      b.setAeroFrame(e, [i & 3, i | 4]);
    }
    b.makeRigid(0);
    this.world = new World(core);
    if (this.world.apply(b).rejected) {
      this.world.free();
      throw Error('Boat construction failed');
    }
    this.positions = this.world.positions();
    this.read();
  }
  private read() {
    const p = (this.positions = this.world.positions());
    this.x = (p[0] + p[21]) / 2;
    this.y = (p[1] + p[22]) / 2;
    this.z = (p[2] + p[23]) / 2;
    const s = this.world.cylinderWaterAt(this.x, this.y, this.z, this.frame);
    this.immersion = depth / 2 + s.depth;
    const arc =
      radius * this.scale * Math.atan2(this.z, radius * this.scale - this.y);
    const next = this.x * forward + arc * around;
    this.speed = (next - this.distance) / STEP_SECONDS;
    this.distance = next;
  }
  advance(omega: number) {
    if (this.finished) return;
    this.frame.omega = [-omega, 0, 0];
    if (this.waterway === 'River' && this.step % 2 === 0) {
      // Fixed supply and outlet, 30 Hz virtual pipe, 60 Hz craft.
      this.current = this.world.core.riverSpeed(
        this.current,
        this.flowing ? 0.12 : 0,
        2,
        omega * omega * radius * this.scale,
      );
      this.frame.cylinder!.current = {
        east: -around * this.current,
        axial: forward * this.current,
        halfWidth: 12,
      };
    }
    this.world.stepInFrame(this.frame);
    this.waterTravel += this.current * STEP_SECONDS;
    this.step++;
    this.read();
  }
  dispose() {
    this.world.free();
  }
}
