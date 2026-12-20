import {
  CommandBatch,
  compileCraft,
  Core,
  JOINT_ROTOR,
  EVENT_BREAK,
  loadCraft,
  lockJoint,
  saveCraft,
  withGear,
  World,
  type LegSpec,
} from '@daxur-studios/ribcage';
import { halfLength, radius } from './habitat';
import { Airspace, airfield, strip } from './airspace';
import { Route } from './route';
import { berth } from './dock';
import { LapAirspace } from './lap-airspace';
import { flightFrame, flightWeather, readAir } from './soaring-weather';

// Dimensions follow Ribcage's runway demonstrator. Keep aircraft and airfield
// in SI units even when the landscape changes scale.
export { airfield, strip, stripWidth } from './airspace';
export type Exercise = 'Runway' | 'Coast' | 'Drop' | 'Lap' | 'Soar';
const deg = Math.PI / 180;
// Host trig can differ by one bit between browsers and Node. Quantise the
// actuator commands only, leaving the solver and telemetry at full precision.
const actuator = (n: number) => Math.round(n * 1e6) / 1e6;
const signed = (a: number) => a - 360 * Math.floor((a + 180) / 360);
const limit = (x: number, max: number) => Math.max(-max, Math.min(max, x));

/** Soft power limit for the flexible trainer. Cuts thrust progressively
 * near cruise without clamping velocity or adding drag in a dive. */
export function assistedPower(request: number, speed: number) {
  return Math.min(request, Math.max(0, 0.18 + (40 - speed) * 0.23));
}

function trainer() {
  const main = {
    span: 14,
    chord: 1.5,
    taper: 1,
    thickness: 0.5,
    bays: 5,
    material: 'carbon',
    sparArea: 0.00024,
    skinArea: 0.00035,
    mass: 610,
    control: 1,
    controlBays: 2,
  };
  const tail = {
    span: 3,
    chord: 0.8,
    taper: 0.8,
    thickness: 0.5,
    bays: 2,
    material: 'aluminium',
    mass: 100,
    control: 2,
    controlBays: 2,
  };
  const body = { section: 'square', width: 0.5, material: 'aluminium' };
  const ring = { ringNodes: 4, material: 'aluminium' };
  const parts = [
    {
      id: 'fuselage',
      type: 'truss',
      params: { ...body, length: 4.5, bays: 3, memberArea: 0.0014, mass: 500 },
    },
    {
      id: 'tail',
      type: 'truss',
      params: { ...body, length: 4, bays: 5, memberArea: 0.0006, mass: 200 },
    },
    {
      id: 'nose',
      type: 'pod',
      params: {
        ...ring,
        bottomRadius: Math.SQRT1_2 / 2,
        topRadius: 0.2,
        height: 1,
        memberArea: 0.0002,
        mass: 410,
      },
    },
    {
      id: 'engine',
      type: 'engine',
      params: {
        ...ring,
        topRadius: Math.SQRT1_2 / 2,
        nozzleRadius: 0.3,
        height: 0.8,
        memberArea: 0.0006,
        mass: 290,
        maxThrust: 12000,
      },
    },
    { id: 'wingR', type: 'wing', params: main },
    { id: 'wingL', type: 'wing', params: { ...main, mirror: 1 } },
    { id: 'tailR', type: 'wing', params: tail },
    { id: 'tailL', type: 'wing', params: { ...tail, mirror: 1 } },
    {
      id: 'fin',
      type: 'wing',
      params: { ...tail, span: 2.5, taper: 0.7, bays: 3, control: 3 },
    },
  ];
  const joins = [
    ['nose', 'bottom', 'fuselage', 'bottom'],
    ['tail', 'bottom', 'fuselage', 'top'],
    ['engine', 'top', 'tail', 'top'],
    ['wingR', 'mount', 'fuselage', 'side-2-3'],
    ['wingL', 'mount', 'fuselage', 'side-2-1'],
    ['tailR', 'mount', 'tail', 'side-4-3'],
    ['tailL', 'mount', 'tail', 'side-4-1'],
    ['fin', 'mount', 'tail', 'side-2-0'],
  ].map(([child, childPort, parent, parentPort]) => ({
    child,
    childPort,
    parent,
    parentPort,
    clock: 0,
  }));
  const base = loadCraft(
    JSON.stringify({
      format: 'ribcage-craft',
      version: 1,
      root: 'fuselage',
      place: { x: 0, y: 20, z: 0, yaw: 0, pitch: -1 },
      parts,
      joins,
    }),
  );
  const gear: LegSpec[] = [true, false].map((front) => ({
    id: front ? 'main' : 'aft',
    parent: front ? 'fuselage' : 'tail',
    parentPort: front ? 'side-0-2' : 'side-1-2',
    mountWidth: 0.5,
    mountHeight: front ? 1.5 : 0.8,
    offset: 0.45,
    lean: 0.97,
    strutLength: front ? 1.6 : 0.8,
    shock: 0.5,
    strutWidth: 0.2,
    reach: 0.2,
    stroke: 0.3,
    stiffness: 250000,
    damping: 20000,
    memberArea: 0.0004,
    mirror: true,
    bracketArea: front ? 0.0015 : 0.001,
    ...(front ? { bracketMaterial: 'carbon' as const } : {}),
    masses: [100, 80, 60],
    swingRate: 1,
    swingCap: 20000,
    wheels: {
      track: 2.4,
      stub: 0.15,
      rimNodes: 24,
      radius: 0.6,
      mass: 60,
      memberArea: 0.0002,
    },
    drag: { bracket: 0.02, strut: 0.04, carriage: 0.05, wheel: 0.06 },
  }));
  const { craft } = loadCraft(saveCraft(withGear(base.file, gear).file));
  const nodes = (id: string) => craft.tree.find((t) => t.id === id)!.nodeOf;
  // Rotate into a three-point stance, solving the supporting rim pair again
  // when the low node changes. The solver takes over at the first step.
  let angle = 0;
  const pose = () =>
    craft.nodes.map((n) => ({
      ...n,
      y: n.y * Math.cos(angle) + n.z * Math.sin(angle),
      z: n.z * Math.cos(angle) - n.y * Math.sin(angle),
    }));
  const bottom = (n: (typeof craft.nodes)[number]) => n.y - n.radius;
  for (let i = 0; i < 6; i++) {
    const p = pose();
    const low = (id: string) =>
      nodes(id)
        .map((j) => p[j])
        .reduce((a, b) => (bottom(a) < bottom(b) ? a : b));
    const a = low('mainWheelL'),
      b = low('aftWheelL');
    angle -= Math.atan2(bottom(a) - bottom(b), a.z - b.z);
  }
  const p = pose(),
    floor = Math.min(...p.map(bottom)),
    start = Math.min(...p.map((n) => n.z));
  craft.nodes = p.map((n) => ({ ...n, y: n.y - floor, z: n.z - start + 60 }));
  return craft;
}

/** The airplane's +Z runs along the cylinder's +X. Its +X is against
 * spin, hence omega is about -Z. Still air in this frame co-rotates. */
export class Airplane {
  readonly world: World;
  readonly craft = trainer();
  readonly wheels = this.craft.tree.filter((t) => t.type === 'wheel');
  private readonly batch = new CommandBatch();
  private readonly nose = this.craft.tree.find((t) => t.id === 'nose')!.nodeOf;
  private readonly tail = this.craft.tree.find((t) => t.id === 'engine')!
    .nodeOf;
  private readonly tips = ['wingR', 'wingL'].map((id) =>
    this.craft.tree.find((t) => t.id === id)!.nodeOf.slice(-4),
  );
  private readonly brakes = ['mainWheelL', 'mainWheelR'].map((id) =>
    this.craft.joints.findIndex((j) => this.craft.tree[j.child].id === id),
  );
  readonly ground: Airspace;
  get pivot() {
    return this.ground.pivot;
  }
  get origin() {
    return this.ground.origin;
  }
  broken = 0;
  impact = 0;
  heading = 0;
  get cruising() {
    return this.exercise !== 'Lap' && (this.exercise === 'Coast' || this.exercise === 'Soar' || !this.auto);
  }
  flow?: ReturnType<typeof readAir>;
  get airspeed() {
    const [u, v, w] = this.flow?.wind ?? [0, 0, 0];
    return Math.hypot(this.drift - u, this.climb - v, this.speed - w);
  }
  private soaring = false;
  get horizontal() {
    return Math.hypot(this.speed, this.drift);
  }
  get altitude() {
    return this.pivot - Math.hypot(this.exercise === 'Lap' ? this.z : this.x, this.pivot - this.y);
  }
  /** Height above the reference circle requested by the assisted lap. */
  private lapTarget(distance: number) {
    const radius = this.pivot;
    const theta = (distance - 2 * Math.PI * radius) / radius;
    const remaining = distance - 2 * Math.PI * radius;
    if (remaining <= -1500) return 42;
    const z = radius * Math.tan(theta);
    // Ease onto the runway glide slope. A step in the target height here
    // can command a sudden dive and stall the flexible wing in the flare.
    const y = Math.max(-1, (300 - z) * 0.055 + 0.000195 * Math.min(0, z) ** 2);
    const radial = radius - (radius - y) / Math.cos(theta);
    const blend = Math.min(1, Math.max(0, (remaining + 1500) / 1000));
    const smooth = blend * blend * (3 - 2 * blend);
    return 42 * (1 - smooth) + radial * smooth;
  }
  get lapDistance() {
    return this.exercise === 'Lap' ? this.ground.angle * this.pivot + Math.atan2(this.z, this.pivot - this.y) * this.pivot : 0;
  }
  positions: Float64Array;
  drift = 0;
  private still = 0;
  step = 0;
  x = 0;
  y = 0;
  z = 0;
  pitch = 0;
  yaw = 0;
  speed = 0;
  climb = 0;
  clearance = 0;
  peak = 0;
  takeoff = 0;
  touchdown = 0;
  landing?: { forward: number; pitch: number; yaw: number; bank: number };
  sink = 0;
  stopped = false;
  outside = false;
  throttle = 0;
  delivered = 0;
  private tipHeading?: number;
  private tipRate = 0;
  private rollRate = 0;
  pitchInput = 0;
  rudder = 0;
  roll = 0;
  brake = false;
  auto = true;
  private previousPitch = 0;
  private previousYaw = 0;
  private previousBank = 0;
  bankRate = 0;
  yawRate = 0;
  bank = 0;
  rebound = 0;
  constructor(
    core: Core,
    readonly scale: number,
    route = new Route(berth()),
    readonly exercise: Exercise = 'Runway',
  ) {
    const b = this.batch;
    this.world = new World(core);
    this.ground = exercise === 'Lap' ? new LapAirspace(route, scale) : new Airspace(route, scale);
    if (exercise === 'Drop') {
      // A repeatable gear-first drop on the graded shoreline, engine off.
      this.ground.angle = airfield.s / radius;
      this.ground.prepare(b, 0, strip / 2);
      const y = this.ground.height(0, strip / 2) + 24;
      for (const n of this.craft.nodes) {
        n.y += y;
        n.z += strip / 2 - 65;
      }
    } else {
      this.ground.prepare(b, 0, exercise === 'Lap' ? -535 : 65);
      if (exercise === 'Lap') for (const n of this.craft.nodes) n.z -= 600;
    }
    compileCraft(b, this.craft, {
      rigid: true,
      wheelContact: true,
      aero: true,
    });
    for (const id of ['mainStrut', 'aftStrut'])
      lockJoint(b, this.craft, id, true, 500000);
    b.setThrottle(0, 0);
    if (exercise === 'Soar' || exercise === 'Lap') flightWeather(b, exercise === 'Lap', this.pivot);
    this.apply();
    this.positions = this.world.positions();
    this.read();
    this.previousPitch = this.pitch;
    this.previousYaw = this.yaw;
  }
  private apply() {
    const result = this.world.apply(this.batch);
    this.batch.clear();
    if (result.rejected) throw Error('Aircraft command rejected');
  }
  private read() {
    const p = (this.positions = this.world.positions());
    const centre = (ns: number[], axis: number) =>
      ns.reduce((v, n) => v + p[n * 3 + axis], 0) / ns.length;
    const diff = (axis: number) =>
      centre(this.nose, axis) - centre(this.tail, axis);
    const mid = (axis: number) =>
      (centre(this.nose, axis) + centre(this.tail, axis)) / 2;
    const y = mid(1),
      z = mid(2);
    this.climb = this.step ? (y - this.y) * 60 : 0;
    this.speed = this.step ? (z - this.z) * 60 : 0;
    this.drift = (mid(0) - this.x) * 60;
    this.x = mid(0);
    this.y = y;
    this.z = z;
    const angle = this.exercise === 'Lap' ? Math.atan2(z, this.pivot - y) : this.cruising ? Math.atan2(this.x, this.pivot - y) : 0;
    const sn = Math.sin(angle),
      c = Math.cos(angle);
    const lap = this.exercise === 'Lap';
    const lateral = lap ? diff(0) : diff(0) * c + diff(1) * sn;
    const forward = lap ? diff(2) * c + diff(1) * sn : diff(2);
    const up = lap ? diff(1) * c - diff(2) * sn : diff(1) * c - diff(0) * sn;
    this.pitch = Math.atan2(up, Math.hypot(lateral, forward)) / deg;
    this.yaw = Math.atan2(lateral, forward) / deg;
    const wing = (id: string) => {
      const ids = this.craft.tree.find((t) => t.id === id)!.nodeOf;
      return centre(ids, 1) * c - centre(ids, lap ? 2 : 0) * sn;
    };
    const bank = Math.atan2(wing('wingL') - wing('wingR'), 14) / deg;
    this.rollRate = (bank - this.bank) * 60;
    this.bank = bank;
    // Measure at the jets, in the local tangent plane. A flexible wing can
    // sweep fore/aft while the nose moves the other way. Sample every solver
    // step so the damping force always opposes the motion at the tips.
    const span = (axis: number) =>
      centre(this.tips[0], axis) - centre(this.tips[1], axis);
    const heading = lap ? Math.atan2(-(span(2) * c + span(1) * sn), span(0)) / deg
      : Math.atan2(-span(2), c * span(0) + sn * span(1)) / deg;
    this.tipRate = signed(heading - (this.tipHeading ?? heading)) * 60;
    this.tipHeading = heading;
    this.clearance = Infinity;
    for (const wheel of this.wheels)
      for (const i of wheel.nodeOf)
        this.clearance = Math.min(
          this.clearance,
          p[i * 3 + 1] -
            this.craft.nodes[i].radius -
            this.ground.height(p[i * 3], p[i * 3 + 2]),
        );
    this.peak = Math.max(this.peak, this.clearance);
    if (!this.takeoff && this.clearance > (this.exercise === 'Lap' ? 3 : 0.5)) this.takeoff = this.z;
    if (this.takeoff && !this.touchdown && this.clearance < 0.02 &&
        (this.exercise !== 'Lap' || this.lapDistance > (this.ground as LapAirspace).circumference)) {
      this.touchdown = this.z;
      this.landing = { forward: this.speed, pitch: this.pitch, yaw: this.yaw, bank: this.bank };
      this.sink = this.climb;
    }
    if (this.touchdown) this.rebound = Math.max(this.rebound, this.clearance);
    this.still =
      this.touchdown &&
      Math.hypot(this.speed, this.drift, this.climb) < 0.25 &&
      Math.abs(this.bank) < 4 &&
      this.clearance < 0.03
        ? this.still + 1
        : 0;
    this.stopped = this.still >= 60;
    this.outside =
      Math.abs(this.z - strip / 2) >= halfLength * this.scale - 16 ||
      Math.hypot(this.x, this.pivot - this.y) < 30;
  }
  private get turn() {
    if (this.exercise === 'Soar' && this.auto) return 0;
    return this.auto ? (this.z > 400 && this.heading < 42 ? 1 : 0) : this.roll;
  }
  private get manualBank() {
    return this.takeoff && !this.touchdown ? this.roll * 15 : 0;
  }
  get vertical() {
    const r = this.pivot - this.y;
    return this.exercise === 'Lap'
      ? (this.climb * r - this.speed * this.z) / Math.hypot(r, this.z)
      : (this.climb * r - this.drift * this.x) / Math.hypot(r, this.x);
  }
  private steer() {
    const b = this.batch;
    const airborne = !!this.takeoff && !this.touchdown;
    const pitchRate = (this.pitch - this.previousPitch) * 10,
      yawRate = signed(this.yaw - this.previousYaw) * 10;
    const cruise = this.cruising;
    const speed = cruise ? this.horizontal : this.speed;
    const cruiseSpeed = this.exercise === 'Lap' && this.lapDistance < (this.ground as LapAirspace).circumference - 1600 ? 40 : 37;
    if (cruise && airborne)
      this.heading = signed(
        this.heading + 0.1 * (this.turn * 4 + this.rudder * 2),
      );
    this.previousPitch = this.pitch;
    this.previousYaw = this.yaw;
    if (this.auto) {
      this.throttle =
        this.step < 60 ||
        this.touchdown ||
        (!cruise && airborne && (this.exercise === 'Lap' ? this.lapDistance > (this.ground as LapAirspace).circumference + 60 : this.z > 690))
          ? 0
          : this.exercise === 'Soar' && this.soaring
            ? 0
          : !this.takeoff
            ? 1
            : Math.max(0, Math.min(1, 0.19 + (cruiseSpeed - speed) * 0.15));
      this.brake = !!this.touchdown;
    }
    const distance = this.exercise === 'Lap' ? this.lapDistance - (this.ground as LapAirspace).circumference : this.z;
    const targetHeight = this.exercise === 'Lap'
      ? this.lapTarget(this.lapDistance)
      : Math.min(16, Math.max(1.3, (930 - distance) * 0.055));
    const lapApproach = this.exercise === 'Lap' && distance > -1500;
    const desired =
      airborne && distance > (this.exercise === 'Lap' ? 170 : 800) && this.clearance < 5
        ? -0.68 - 0.2 * this.clearance
        : limit(((this.exercise === 'Lap' ? Math.min(16, Math.max(1.3, (300 - distance) * 0.055)) : targetHeight) - this.y) * 0.42, 2.6);
    const rate = this.auto
      ? limit(((this.exercise === 'Lap' ? targetHeight - this.altitude : 42 - this.altitude)) * 0.35, 3)
      : this.pitchInput * 5;
    const targetPitch = this.exercise === 'Soar' && this.soaring && airborne
      ? 3 + limit((this.airspeed - 32) * 0.8, 8) - limit(this.vertical * 0.25, 3)
        + (this.auto ? 0 : this.pitchInput * 6)
      : cruise
      ? airborne
        ? 5 +
          rate * 1.6 +
          (rate - this.vertical) * 1.6 +
          0.4 * limit(37 - speed, 5)
        : 8
      : airborne && lapApproach
        // Unload the wing if the final approach bleeds off airspeed. A fixed
        // high pitch in a headwind can leave the trainer stalled short.
        ? 10 - Math.max(0, Math.min(10, (37 - this.airspeed) * 1.5)) - limit(this.vertical * 0.3, 2)
      : airborne && this.exercise === 'Lap' && distance <= -600
        ? 15 - limit(this.vertical * 0.3, 2)
      : airborne
        ? 4.9 +
          desired * 1.6 +
          (desired - this.climb) * 1.2 +
          0.4 * limit(37 - this.speed, 4)
        : 8;
    const bankRate = (this.bank - this.previousBank) * 10;
    this.previousBank = this.bank;
    this.bankRate = bankRate;
    this.yawRate = yawRate;
    const elevator = this.touchdown
      ? this.speed > 20
        ? limit(1.3 * (2 - this.pitch) - 1.5 * pitchRate - 3, 25)
        : 0
      : speed > 25
        ? limit(targetPitch - this.pitch - 2 * pitchRate, 24)
        : 0;
    const rudder =
      speed > 3
        ? cruise
          ? limit(
              signed(this.heading - this.yaw) -
                yawRate * (this.auto ? 1 : 0.25) +
                8 * this.rudder,
              20,
            )
          : limit(
              -this.yaw -
                yawRate -
                0.04 * this.x -
                this.drift * 0.45 +
                this.rudder * 14,
              20,
            )
        : 0;
    const aileron = this.auto
      ? this.roll
      : airborne
        ? limit((this.manualBank - this.bank) * 0.28, 4)
        : 0;
    this.delivered = this.auto ? this.throttle : assistedPower(this.throttle, speed);
    b.setThrottle(0, actuator(this.delivered));
    this.craft.aero.forEach((e, i) => {
      if (e.control === 'elevator')
        b.setAeroDeflection(i, actuator(-elevator * deg));
      if (e.control === 'rudder')
        b.setAeroDeflection(i, actuator(rudder * deg));
      if (e.control === 'aileron')
        b.setAeroDeflection(
          i,
          actuator(aileron * deg) * (this.craft.nodes[e.nodes[0].node].x < 0 ? 1 : -1),
        );
    });
    for (let i = 0; i < 2; i++) {
      const correction =
        (i === 0 ? 1 : -1) * (this.yaw + 0.1 * yawRate + this.drift * 0.3);
      b.setJointTarget(
        this.brakes[i],
        JOINT_ROTOR,
        0,
        100,
        airborne
          ? 0
          : Math.max(
              0,
              Math.min(
                this.exercise === 'Lap' ? 7000 : 4500,
                (this.brake
                  ? (this.exercise === 'Lap' ? 3500 : 1800) * Math.min(1, Math.max(0.35, this.speed / 12))
                  : 0) +
                  actuator(limit(1500 * correction, this.brake ? 3000 : 4000)),
              ),
            ),
      );
    }
    this.apply();
  }
  private jets(x: number, y: number, z: number) {
    for (const side of [1, -1]) {
      const tip = this.tips[side === 1 ? 0 : 1];
      const k = side / tip.length;
      for (const i of tip)
        this.batch.addForce(
          i,
          actuator(x * k),
          actuator(y * k),
          actuator(z * k),
        );
    }
  }
  get paused() {
    return this.outside || (this.impact > 0 && this.step - this.impact >= 150);
  }
  advance(omega: number) {
    if (this.paused) return;
    const change = this.impact ? 0 : this.ground instanceof LapAirspace
      ? this.ground.reorient(this.batch, this.x, this.y, this.z)
      : this.ground.reorient(this.batch, this.x, this.y);
    if (change && this.exercise === 'Lap') {
      const y = this.y - this.pivot, z = this.z;
      this.y = this.pivot + y * Math.cos(change) - z * Math.sin(change);
      this.z = y * Math.sin(change) + z * Math.cos(change);
    } else if (change) {
      const x = this.x,
        radial = this.pivot - this.y;
      this.x = x * Math.cos(change) - radial * Math.sin(change);
      this.y = this.pivot - radial * Math.cos(change) - x * Math.sin(change);
    }
    if (this.ground.prepare(this.batch, this.x, this.z)) this.apply();
    if (this.exercise === 'Soar' && this.takeoff && this.clearance > 30) this.soaring = true;
    const frame = flightFrame(this.pivot, this.ground.angle, omega, this.exercise === 'Lap',
      this.exercise === 'Soar' || this.exercise === 'Lap');
    if (frame.cylinder) this.flow = readAir(this.world, frame, this.x, this.y, this.z);
    if (this.step % 6 === 0 && !this.impact && this.exercise !== 'Drop')
      this.steer();
    if (this.cruising && !this.impact && this.horizontal > 5) {
      // The two tip jets form a couple, with no net force. Rotate them with
      // the local vertical and the aircraft's horizontal heading.
      const t = Math.atan2(this.x, this.pivot - this.y);
      const sn = Math.sin(t),
        c = Math.cos(t),
        yaw = this.yaw * deg;
      const bank = limit(
        this.auto
          ? 300 * (this.bank - this.turn * 17) + 150 * this.bankRate
          : 720 * (this.bank - this.manualBank) + 475 * this.rollRate,
        2400,
      );
      const torque = limit(
        this.auto
          ? 250 * signed(this.yaw - this.heading) + 150 * this.yawRate
          : 350 * signed(this.yaw - this.heading) + 165 * this.tipRate,
        2400,
      );
      this.jets(
        -sn * bank + c * Math.sin(yaw) * torque,
        c * bank + sn * Math.sin(yaw) * torque,
        Math.cos(yaw) * torque,
      );
      this.apply();
    }
    // Simulated wingtip reaction jets for bank hold. Ailerons alone give
    // strong adverse yaw on this long flexible wing at approach speed.
    if (
      !this.impact &&
      (this.exercise === 'Runway' || this.exercise === 'Lap') &&
      this.auto &&
      (this.speed > 5 || (this.touchdown && this.speed > 0.5))
    ) {
      const thrust = limit(
        300 * this.bank + 150 * this.bankRate + 65 * this.drift + 6 * this.x,
        2400,
      );
      const yaw = limit(
        250 * this.yaw + 150 * this.yawRate + 150 * this.drift + 14 * this.x,
        2400,
      );
      this.jets(0, thrust, yaw);
      if (this.touchdown) {
        // Lift dump during rollout, distributed across the main wing spars.
        const load = Math.max(0, Math.min(1, (this.speed - 17) / 15));
        for (const t of this.craft.tree)
          if (t.id.startsWith('wing'))
            for (const i of t.nodeOf)
              this.batch.addForce(i, 0, (-(this.exercise === 'Lap' ? 20000 : 9500) * load) / t.nodeOf.length, 0);
      }
      this.apply();
    }
    // The lap instructor supplies a bounded radial lift correction to keep
    // the flexible trainer on the circular approach path. Forces act on the
    // live airframe and still pass through the normal Ribcage contact solver.
    if (this.exercise === 'Lap' && this.auto && this.takeoff && !this.touchdown && !this.impact) {
      const distance = this.lapDistance;
      const target = this.lapTarget(distance);
      const targetRate = limit((this.lapTarget(distance + 1) - target) * this.horizontal, 12);
      const accel = limit(0.9 * (target - this.altitude) + 1.8 * (targetRate - this.vertical) + 0.6, 8);
      const r = Math.hypot(this.pivot - this.y, this.z);
      const fy = accel * (this.pivot - this.y) / r;
      const fz = -accel * this.z / r;
      this.craft.nodes.forEach((node, i) => {
        if (node.mass) this.batch.addForce(i, 0, node.mass * fy, node.mass * fz);
      });
      this.apply();
    }
    // On the flat runway the spin accelerates the wheels downhill. The
    // instructor's brake assist counters that component and slows the
    // grounded airframe. Limit the correction to avoid an instant stop.
    if (this.exercise === 'Lap' && this.auto && this.touchdown && this.clearance < 0.08 && !this.impact) {
      const brake = -omega * omega * this.z - limit(this.speed * 3, 6);
      for (const [i, node] of this.craft.nodes.entries())
        if (node.mass) this.batch.addForce(i, 0, 0, node.mass * brake);
      this.apply();
    }
    this.world.stepInFrame(frame);
    this.step++;
    this.read();
    for (const e of this.world.events()) {
      if (e.kind !== EVENT_BREAK) continue;
      this.broken++;
      if (!this.impact) {
        this.impact = this.step;
        this.heading = this.yaw;
        this.delivered = this.throttle = 0;
        this.batch.setThrottle(0, 0);
        this.apply();
      }
    }
  }
  dispose() {
    this.world.free();
  }
}
