import { InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, DynamicDrawUsage } from 'three';
import type { Vec3 } from './water-shape';

/** Most drops in the air at once. The oldest make way. */
export const SPRAY_POOL = 3072;
const GRAVITY = 9.81;

/** One drop or puff of mist, in the body frame. */
export interface SprayDrop {
  readonly from: Vec3;
  readonly velocity: Vec3;
  /** Local vertical, which gravity pulls against. */
  readonly up: Vec3;
  /** Seconds in the air. */
  readonly life: number;
  readonly size: number;
  /** 0 is a drop on a ballistic path. 1 is mist, which the air soon stops. */
  readonly mist: number;
}

/**
 * Drops thrown off the water. Each is a record of where, when and how fast it left. Its path follows from the clock
 * alone, so nothing moves on the CPU and a paused clock holds every drop still.
 */
export class WaterSpray {
  readonly geometry = new InstancedBufferGeometry();
  /** Drops are stored relative to this body-frame point, so they keep their precision anywhere on a planet. */
  readonly anchor: [number, number, number] = [0, 0, 0];
  private readonly from: InstancedBufferAttribute;
  private readonly speed: InstancedBufferAttribute;
  private readonly rise: InstancedBufferAttribute;
  private readonly ends = new Float64Array(SPRAY_POOL);
  private head = 0;
  private latest = -Infinity;
  /** Start of the shader's clock, moved along so that single precision keeps milliseconds. */
  epoch = 0;

  constructor() {
    const live = (size: number) => {
      const attribute = new InstancedBufferAttribute(new Float32Array(SPRAY_POOL * size), size);
      attribute.setUsage(DynamicDrawUsage);
      return attribute;
    };
    this.geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    /** Place and time of birth. */
    this.geometry.setAttribute('sprayFrom', (this.from = live(4)));
    /** Velocity and size. */
    this.geometry.setAttribute('spraySpeed', (this.speed = live(4)));
    /** Vertical, then life, negative for mist. */
    this.geometry.setAttribute('sprayRise', (this.rise = live(4)));
    this.geometry.instanceCount = SPRAY_POOL;
  }

  /** True while any drop is in the air. */
  alive(time: number): boolean {
    return time < this.latest;
  }

  add({ from, velocity, up, life, size, mist }: SprayDrop, time: number): void {
    // An idle pool starts again near the new splash. So does one whose drops are too far away to see from there.
    const far = Math.hypot(from[0] - this.anchor[0], from[1] - this.anchor[1], from[2] - this.anchor[2]) > 20_000;
    if (far || !this.alive(time)) {
      this.anchor.splice(0, 3, ...from);
      this.epoch = time;
      this.rise.array.fill(0);
      this.ends.fill(0);
      this.latest = -Infinity;
    }
    const i = this.head;
    this.head = (i + 1) % SPRAY_POOL;
    const a = this.anchor;
    this.from.setXYZW(i, from[0] - a[0], from[1] - a[1], from[2] - a[2], time - this.epoch);
    this.speed.setXYZW(i, velocity[0], velocity[1], velocity[2], size);
    this.rise.setXYZW(i, up[0], up[1], up[2], mist > 0 ? -life : life);
    this.ends[i] = time + life;
    this.latest = Math.max(this.latest, this.ends[i]);
    this.from.needsUpdate = this.speed.needsUpdate = this.rise.needsUpdate = true;
  }

  /**
   * Something meets the water at `speed` metres per second: a crown of drops thrown up and outwards, and mist.
   *
   * @param random Numbers from 0 to 1. Pass a seeded source for repeatable splashes.
   */
  splash(at: Vec3, up: Vec3, across: Vec3, along: Vec3, speed: number, radius: number, time: number, random: () => number): void {
    const strength = Math.min(1, speed / 12);
    const drops = Math.round(10 + 90 * strength * Math.min(2, 0.5 + radius));
    for (let n = 0; n < drops; n++) {
      const angle = 2 * Math.PI * random();
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      // A leaning crown: most drops leave the rim, a few shoot up the middle.
      const middle = random() < 0.22;
      const lift = speed * (middle ? 0.35 + 0.4 * random() : 0.18 + 0.36 * random());
      const out = speed * (middle ? 0.05 : 0.12 + 0.2 * random());
      const rim = radius * (middle ? 0.3 * random() : 0.8 + 0.3 * random());
      const mist = n % 6 === 0 ? 1 : 0;
      this.add(
        {
          from: [0, 1, 2].map((k) => at[k] + (across[k] * c + along[k] * s) * rim) as unknown as Vec3,
          velocity: [0, 1, 2].map((k) => (across[k] * c + along[k] * s) * out + up[k] * lift) as unknown as Vec3,
          up,
          life: mist ? 0.7 + 0.9 * random() : Math.max(0.25, (2 * lift) / GRAVITY),
          size: mist ? 0.25 + 0.5 * radius * random() : 0.018 + 0.05 * random() * random() * (0.6 + strength),
          mist,
        },
        time,
      );
    }
  }

  dispose(): void {
    this.geometry.dispose();
  }
}
