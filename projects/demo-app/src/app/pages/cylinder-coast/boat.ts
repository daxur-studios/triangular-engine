import {
  CommandBatch,
  Core,
  NO_SEGMENT,
  STEP_SECONDS,
  World,
  type FrameMotion,
} from '@daxur-studios/ribcage';
import { radius } from './habitat';

import { launches, River, Shore, type Waterway } from './waterway';
export type { Waterway } from './waterway';

const width = 2.2,
  length = 4.8,
  depth = 0.78,
  draft = 0.22;
const mass = width * length * draft * 1000;

/** One sealed rigid hull. The two screws act on the stern nodes and
 * Ribcage applies pressure, drag, ground contacts and frame forces. */
export class Boat {
  readonly world: World;
  readonly frame: FrameMotion;
  readonly origin;
  readonly shore = new Shore();
  readonly river: River;
  private readonly commands = new CommandBatch();
  heading = 0;
  throttle = 0;
  helm = 0;
  positions: Float64Array;
  step = 0;
  x = 0;
  y = 0;
  z = 0;
  speed = 0;
  distance = 0;
  current = 0;
  immersion = 0;
  flowing = true;
  clearance = Infinity;
  get region() {
    return this.axial < 7450 ? 'River' : this.axial < 7900 ? 'Mouth' : 'Lake';
  }
  get axial() {
    return this.origin.x + this.x / this.scale;
  }
  get station() {
    return (
      this.origin.s + radius * Math.atan2(this.z, radius * this.scale - this.y)
    );
  }
  constructor(
    core: Core,
    readonly scale: number,
    readonly waterway: Waterway,
  ) {
    this.origin = { ...launches[waterway] };
    this.river = new River(core, scale);
    const angle =
      waterway === 'River' ? -0.72 : waterway === 'Lake' ? Math.PI : 0;
    const forward = Math.cos(angle),
      around = Math.sin(angle);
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
        current: { east: 0, axial: 0 },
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
    this.shore.prepare(b, this.origin, scale, 0, 0, true);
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
    const r = radius * this.scale;
    const a = Math.atan2(this.z, r - this.y);
    const c = Math.cos(a),
      s = Math.sin(a);
    this.heading = Math.atan2(
      p[12] - p[0],
      (p[14] - p[2]) * c + (p[13] - p[1]) * s,
    );
    const { vel } = this.world.bodies();
    this.speed = Math.hypot(vel[0], vel[1] * s + vel[2] * c);
    const water = this.world.cylinderWaterAt(
      this.x,
      this.y,
      this.z,
      this.frame,
    );
    this.immersion = depth / 2 + water.depth;
    this.clearance = Infinity;
    for (const i of [0, 3, 12, 15]) {
      const h = r - Math.hypot(p[i + 2], r - p[i + 1]);
      const bed = this.shore.bed(
        this.origin.x + p[i] / this.scale,
        this.origin.s + radius * Math.atan2(p[i + 2], r - p[i + 1]),
      );
      this.clearance = Math.min(this.clearance, h - bed * this.scale - 0.05);
    }
  }

  advance(omega: number) {
    const b = this.commands;
    b.clear();
    const r = radius * this.scale;
    this.frame.omega = [-omega, 0, 0];
    if (this.step % 2 === 0)
      this.river.advance(this.flowing, omega * omega * r);
    const flow = this.river.sample(this.axial, this.station);
    this.current = Math.hypot(flow.x, flow.s);
    this.frame.cylinder!.current = { east: -flow.s, axial: flow.x };

    // Rotate the live hull, including its velocity, to keep the bed
    // single-valued. The view's cut and morph never enter this calculation.
    let a = Math.atan2(this.z, r - this.y);
    const rotated = Math.abs(a) > 0.075;
    if (rotated) {
      b.sendMove([0, 0, 0], [a, 0, 0], [{ node: 0, pivot: [0, r, 0] }]);
      this.origin.s += radius * a;
      a = 0;
    }
    this.shore.prepare(
      b,
      this.origin,
      this.scale,
      this.x,
      rotated ? 0 : this.z,
      rotated,
    );
    const sn = Math.sin(a),
      cs = Math.cos(a);
    const { omega: spin } = this.world.bodies();
    const angle = Math.atan2(this.z, r - this.y);
    const yaw = spin[1] * Math.cos(angle) - spin[2] * Math.sin(angle);
    const turn = Math.max(
      -3200,
      Math.min(3200, (-this.helm * 0.55 - yaw) * 8200),
    );
    for (const i of [0, 1]) {
      const p = this.positions;
      const wet = Math.hypot(p[3 * i + 2], r - p[3 * i + 1]) - r;
      // Ease off in the shallows to avoid stranding both screws.
      // Reverse can still pull a grounded bow away from the bank.
      const power =
        this.throttle > 0 ? Math.max(0, Math.min(1, this.clearance / 1.5)) : 1;
      const thrust =
        (this.throttle * power * 4800 + (i ? -turn : turn)) *
        Math.max(0, Math.min(1, (wet + 0.2) / 0.26));
      const along = thrust * Math.cos(this.heading);
      b.addForce(i, thrust * Math.sin(this.heading), along * sn, along * cs);
    }
    if (this.world.apply(b).rejected)
      throw Error('Boat control or terrain rejected');
    this.world.stepInFrame(this.frame);
    this.step++;
    this.read();
    this.distance += this.speed * STEP_SECONDS;
  }
  dispose() {
    this.world.free();
  }
}
