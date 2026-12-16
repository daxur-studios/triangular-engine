import {
  assemble,
  buildAssembly,
  CommandBatch,
  compileCraft,
  JOINT_SERVO,
  unitRoverCraftFile,
  World,
} from '@daxur-studios/ribcage';
import { Quaternion, Vector3 } from 'three';
import { depth, roof, width, wrap } from './dock';
import { Address, radius } from './habitat';
import { GroundWindow, ring, Route } from './route';

const wheelbase = 14,
  track = 11,
  spawnYaw = 4; // 15-degree increments
const topSpeed = 25;
const torque = 19000; // N m per wheel, including braking under reduced apparent gravity
const up = new Vector3(0, 1, 0);
const spawnRotation = new Quaternion().setFromAxisAngle(
  up,
  (-spawnYaw * Math.PI) / 12,
);

// Node and Chrome can disagree on Math.atan2 by one bit. For this steering
// range (minimum turn radius 40, half-track 5.5, wheelbase 14), the tangent
// of the half-angle is below 0.2 in magnitude. The atan series through t^21
// then has truncation error below 2e-17 radians after doubling.
function steeringAngle(longitudinal: number, lateral: number, length: number) {
  const t = longitudinal / (length + lateral);
  let series = 0;
  for (let n = 21; n >= 1; n -= 2) series = 1 / n - t * t * series;
  return 2 * t * series;
}

/** Flat contact field in the rotating tangent frame. The core extends the
 * boundary samples indefinitely, so surround the roof with a lower level. */
function deck(cmd: CommandBatch, scale: number) {
  const cell = 30,
    nx = width / cell + 3,
    nz = depth / cell + 3;
  cmd.setTerrain(
    nx,
    nz,
    -(width / 2 + cell) * scale,
    -(depth / 2 + cell) * scale,
    cell * scale,
    1.35,
  );
  const heights = new Float64Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++)
      if (!i || !j || i === nx - 1 || j === nz - 1)
        heights[j * nx + i] = -roof * scale;
  cmd.allTerrainHeights(heights);
}

function chassis(scale: number) {
  const file = unitRoverCraftFile({
    rover: {
      length: wheelbase * scale,
      width: 8 * scale,
      height: 3 * scale,
      stub: 3 * scale,
      chassisMass: 4000 * scale,
      x: -50 * scale,
      z: -72 * scale,
      axleHeight: 6 * scale,
      wheel: {
        rimNodes: 8,
        radius: 3 * scale,
        nodeRadius: 0.05 * scale,
        mass: 400 * scale,
        material: 'aluminium',
        memberArea: 0.002,
      },
    },
    sag: 0.35 * scale,
    shock: 1.65 * scale - 0.05,
    stroke: 1.5 * scale,
    dampingRatio: 0.9,
    designRadius: 40 * scale,
    throttleCap: torque * scale ** 2,
    brakeCap: torque * scale ** 2,
    steerRate: 1,
    steerCap: 150000 * scale,
  });
  return assemble(
    buildAssembly({ ...file, place: { ...file.place!, yaw: spawnYaw } }),
  );
}

/** A single Ribcage vessel for the whole circuit, including the deck. */
export class Rover {
  readonly bodies = Array.from({ length: 5 }, () => ({
    position: new Vector3(),
    rotation: new Quaternion(),
  }));
  readonly centre = this.bodies[0].position;
  readonly forward = new Vector3();
  private readonly craft: ReturnType<typeof chassis>;
  private readonly axle = new Vector3();
  private readonly delta = new Vector3();
  drive: -1 | 0 | 1 = 0;
  steer = 0;
  private steering = 0;
  speed = 0;
  contacts = 0;
  losses = 0;
  landed = false;
  maxGap = 0;
  offDeck = false;
  readonly ground = new GroundWindow();
  route: Route;
  assist = false;
  distance = 0;
  private start = 0;

  get station() {
    return (
      this.ground.station +
      radius * Math.atan2(this.centre.z, this.route.axis + roof - this.centre.y)
    );
  }

  get origin() {
    const p = this.route.site;
    return { ...p, s: p.s + this.ground.station };
  }

  private get forwardAlongRing() {
    const radial = this.route.axis + roof - this.centre.y;
    const z = this.centre.z;
    const r = Math.sqrt(radial * radial + z * z);
    return r ? (this.forward.z * radial + this.forward.y * z) / r : 0;
  }

  get heading() {
    return Math.atan2(this.forward.x, this.forwardAlongRing);
  }

  constructor(
    readonly scale: number,
    site: Address,
  ) {
    this.route = new Route(site);
    this.craft = chassis(scale);
  }

  relocate(site: Address) {
    this.route = new Route(site);
    this.ground.invalidate();
  }

  build(cmd: CommandBatch) {
    deck(cmd, this.scale);
    compileCraft(cmd, this.craft, { rigid: true, wheelContact: true });
    cmd.makeRigid(0);
  }

  reset() {
    this.ground.reset();
    this.distance = this.start = 0;
    this.assist = false;
    this.drive = this.steer = this.steering = this.losses = this.maxGap = 0;
    this.offDeck = this.landed = false;
  }

  save() {
    return {
      ground: this.ground.save(),
      drive: this.drive,
      steer: this.steer,
      steering: this.steering,
      assist: this.assist,
      start: this.start,
      landed: this.landed,
      losses: this.losses,
      maxGap: this.maxGap,
    };
  }

  restore(state: ReturnType<Rover['save']>, world: World) {
    this.ground.restore(state.ground);
    this.drive = state.drive;
    this.steer = state.steer;
    this.steering = state.steering;
    this.assist = state.assist;
    this.start = state.start;
    this.landed = state.landed;
    this.losses = state.losses;
    this.maxGap = state.maxGap;
    this.readPose(world);
  }

  controls(cmd: CommandBatch) {
    const { scale } = this;
    const { x, y, z } = this.centre;
    this.ground.prepare(cmd, this.route, scale, x, y - roof, z);
    if (this.assist && this.landed) {
      // Pure pursuit to the centreline. Only the driver's inputs change.
      const ahead = 110;
      // Cross the projected heading with the target (-x, ahead) directly.
      // Converting through angles feeds runtime-specific rounding into the servo.
      const along = this.forwardAlongRing;
      const side = this.forward.x;
      const length = Math.sqrt(along * along + side * side);
      const turn = length
        ? (-2 * (x * along + ahead * side)) / ((ahead * ahead + x * x) * length)
        : 0;
      this.steer = Math.max(
        -1,
        Math.min(1, turn * (40 + this.speed ** 2 / (2.75 * scale))),
      );
      this.drive = 1;
    }
    // Ackermann steering. Limit lateral acceleration at speed, and drive
    // each wheel according to its distance from the instantaneous turn centre.
    this.steering += ((this.steer - this.steering) * 0.06) / Math.sqrt(scale);
    const curvature = this.steering / (40 * scale + this.speed ** 2 / 2.75);
    this.craft.joints.forEach((_, i) => {
      const side = i < 2 ? 1 : -1;
      const lateral = 1 + side * track * 0.5 * scale * curvature;
      const front = i === 0 || i === 3;
      const longitudinal = front ? wheelbase * scale * curvature : 0;
      const length = Math.sqrt(lateral * lateral + longitudinal * longitudinal);
      if (front)
        cmd.setJointTarget(
          i,
          JOINT_SERVO,
          steeringAngle(longitudinal, lateral, length),
          1 / Math.sqrt(scale),
          150000 * scale ** 2,
        );
      cmd.setUnitSpin(
        i,
        (-side * this.drive * topSpeed * Math.sqrt(scale) * length) /
          this.craft.wheels![i].radius,
        torque * scale ** 2,
      );
    });
  }

  read(world: World) {
    const gap = this.readPose(world);
    if (this.assist && this.distance >= ring) {
      this.assist = false;
      this.drive = this.steer = 0;
    }
    if (this.contacts === 4) this.landed = true;
    if (this.landed) {
      if (this.contacts !== 4) this.losses++;
      this.maxGap = Math.max(gap, this.maxGap);
    }
  }

  // Refresh the display and controller inputs without counting a second tick
  // when reading the same pose back from a checkpoint.
  private readPose(world: World) {
    const { centre, scale } = this;
    const state = world.bodies();
    const positions = world.positions();
    this.bodies.forEach(({ position, rotation }, i) => {
      position.fromArray(state.centre, 3 * i).divideScalar(scale);
      position.y += roof;
      const q = 4 * i;
      rotation
        .set(state.rot[q + 1], state.rot[q + 2], state.rot[q + 3], state.rot[q])
        .multiply(spawnRotation);
    });
    this.forward.set(1, 0, 0).applyQuaternion(this.bodies[0].rotation);
    this.speed = this.delta.fromArray(state.vel).dot(this.forward);
    // atan2 can differ by one bit across runtimes. Use a common nanometre
    // grid for the lap origin and finish decision, leaving the pose untouched.
    const station = Math.round(this.station * 1e9) / 1e9;
    if (!this.landed) this.start = station;
    this.distance = station - this.start;
    this.offDeck =
      Math.abs(wrap(this.ground.station)) > 0.01 ||
      Math.abs(centre.x) > width / 2 ||
      Math.abs(centre.z) > depth / 2;
    // The public API exposes no wheel impulses. Measure actual hub-to-plane
    // clearance using the rolling circle projected onto the contact normal.
    this.contacts = 0;
    let gap = 0;
    this.craft.wheels!.forEach(({ a, b, radius }, i) => {
      const p = this.bodies[i + 1].position;
      this.axle
        .fromArray(positions, 3 * a)
        .sub(this.delta.fromArray(positions, 3 * b))
        .normalize();
      const {
        normal: [nx, ny, nz],
        offset,
      } = world.core.groundSample(
        world.host,
        p.x * scale,
        (p.y - roof) * scale,
        p.z * scale,
      );
      const projection = this.axle.x * nx + this.axle.y * ny + this.axle.z * nz;
      const distance = Math.abs(
        (p.x * nx + (p.y - roof) * ny + p.z * nz) * scale -
          offset -
          radius * Math.sqrt(Math.max(0, 1 - projection ** 2)),
      );
      if (distance < 0.015 * scale) this.contacts++;
      gap = Math.max(gap, distance);
    });
    return gap;
  }
}
