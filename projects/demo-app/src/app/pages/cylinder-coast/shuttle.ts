import { CommandBatch, STEP_SECONDS, World } from '@daxur-studios/ribcage';
import { Vector3 } from 'three';
import { roof } from './dock';

// Twin running rails on the roof. All dimensions are reference metres.
export const gauge = 21,
  axle = 32,
  rail = roof + 24,
  railRadius = 2,
  shoe = 9;
export const railEnd = 420;
const start = -145,
  drop = 19,
  mass = 100;
const firstBeam = 0,
  firstShoe = 4;
const sign = (i: number, bit: number) => (i & bit ? 1 : -1);

/** Four sliding shoes on a braced chassis. The solver owns the normal reaction.
 * Rail ends are pinned in the same roof coordinates as the rover terrain. */
export class Shuttle {
  readonly feet = Array.from({ length: 4 }, () => new Vector3());
  readonly centre = new Vector3();
  speed = 0;
  drive: -1 | 0 | 1 = 0;
  contacts = 0;
  landed = false;
  losses = 0;
  maxGap = 0;
  private readonly previous = new Vector3();
  private readonly previousX = new Float64Array(4);
  private hold = 0;

  constructor(private readonly scale: number) {
    this.reset();
  }

  reset() {
    this.hold = 0;
    this.drive = this.speed = this.contacts = this.losses = this.maxGap = 0;
    this.landed = false;
    this.centre.set(0, rail + railRadius + shoe + drop, start);
    this.previous.copy(this.centre);
    this.feet.forEach((p, i) =>
      p
        .copy(this.centre)
        .add(new Vector3(sign(i, 1) * gauge, 0, sign(i, 2) * axle)),
    );
    this.feet.forEach((p, i) => (this.previousX[i] = p.x));
  }

  build(cmd: CommandBatch) {
    const node = (x: number, y: number, z: number, inv: number, r: number) => {
      const k = this.scale;
      cmd.addNode(x * k, (y - roof) * k, z * k, inv, r * k);
    };
    const beam = (a: number, b: number, length: number) =>
      cmd.addBeam(a, b, {
        rest: length * this.scale,
        compliance: 0,
        damping: 0,
        yieldStrain: 1,
        breakStrain: 2,
      });
    // Two contact beams and a pinned tie make one track vessel.
    for (let i = 0; i < 4; i++)
      node(sign(i, 1) * gauge, rail, sign(i, 2) * railEnd, 0, railRadius);
    for (let i = 0; i < 2; i++)
      beam(i, i + 2, railEnd * 2);
    beam(0, 1, gauge * 2);
    for (const p of this.feet) node(p.x, p.y, p.z, 1 / mass, shoe);
    for (let i = 0; i < 4; i++)
      for (let j = i + 1; j < 4; j++)
        beam(
          firstShoe + i,
          firstShoe + j,
          this.feet[i].distanceTo(this.feet[j]),
        );
    cmd.setCollide('beams', firstBeam, [true, true]);
    cmd.setCollide('nodes', firstShoe, [true, true, true, true]);
    cmd.setContact(0, 4);
  }

  controls(cmd: CommandBatch) {
    const { scale, drive, speed, centre } = this;
    const room = Math.max(0, (railEnd - axle - 35 - centre.z * drive) * scale);
    const target =
      drive * Math.min(48 * Math.sqrt(scale), Math.sqrt(2 * 7 * room));
    // Integrate speed error at rest to hold the carriage on the inclined
    // ends of the deck. Ribcage supplies the full rotating-frame field.
    const grounded = this.contacts === 4;
    this.hold =
      grounded && target === 0
        ? Math.max(-3, Math.min(3, this.hold - 12 * speed * STEP_SECONDS))
        : 0;
    const motor = grounded
      ? Math.max(-12, Math.min(12, (target - speed) * 7 + this.hold))
      : 0;
    this.feet.forEach(({ x }, i) => {
      const vx = ((x - this.previousX[i]) * scale) / STEP_SECONDS;
      this.previousX[i] = x;
      const fx = -80 * (x - sign(i, 1) * gauge) * scale - 14 * vx;
      cmd.addForce(firstShoe + i, mass * fx, 0, mass * motor);
    });
    this.previous.copy(centre);
  }

  read(world: World) {
    const pos = world.positions(),
      pairs = world.craftPairs();
    this.centre.set(0, 0, 0);
    let mask = 0,
      gap = 0;
    for (let i = 0; i < pairs.kind.length; i++) {
      const index = pairs.a[i] - firstShoe;
      if (
        pairs.kind[i] !== 1 ||
        index < 0 ||
        index >= 4 ||
        pairs.b[i] !== firstBeam + (index & 1)
      )
        continue;
      const distance = Math.abs(pairs.gap[i]);
      if (distance < 0.001) mask |= 1 << index;
      gap = Math.max(gap, distance);
    }
    this.contacts = 0;
    this.feet.forEach((p, i) => {
      p.fromArray(pos, (firstShoe + i) * 3).divideScalar(this.scale);
      p.y += roof;
      this.centre.addScaledVector(p, 0.25);
      if (mask & (1 << i)) this.contacts++;
    });
    this.speed =
      ((this.centre.z - this.previous.z) * this.scale) / STEP_SECONDS;
    if (this.contacts === 4) this.landed = true;
    if (this.landed) {
      if (this.contacts !== 4) this.losses++;
      this.maxGap = Math.max(this.maxGap, gap);
    }
  }
}
