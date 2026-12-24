import { flatSurface, type GroundPoint, type IHandSurface } from './hand-surface';
import type { IPresenceView, PresencePosition } from './presence';

export interface ICursorHandOptions {
  readonly start: GroundPoint;
  /** Which side this partner likes to look from, in radians. */
  readonly azimuth?: number;
  /** Pass a seeded one for movement that repeats. */
  readonly random?: () => number;
  /**
   * How big the world is to this hand. 1 suits a site a few hundred units across, seen from about 260 away.
   * Speed, sway and viewing distance all follow it.
   */
  readonly scale?: number;
  /** The ground it moves over. Flat unless given. */
  readonly surface?: IHandSurface;
}

interface ILeg {
  readonly to: GroundPoint;
  readonly seconds: number;
  /** Time to rest at the end. */
  readonly rest: number;
}

/** Seconds a remark stays up. */
const SAY_SECONDS = 4.5;
/** Beyond this, a hand slightly overshoots and corrects. */
const OVERSHOOT_FROM = 120;
/** How far a resting hand sways, and how long it takes to steady before doing something precise. */
const SWAY = 1.5;
const STEADY_SECONDS = 1;

/**
 * The hand and eyes of an AI partner: a cursor that glides, hesitates, sways and looks where it works.
 * Coded and model-driven partners share it, so how someone decides never shows in how they move.
 */
export class CursorHand {
  #at: GroundPoint;
  #from: GroundPoint;
  #legs: ILeg[] = [];
  #legTime = 0;
  #now = 0;
  #say: string | null = null;
  #sayUntil = 0;
  /** 0 is a steady hand, 1 is a relaxed one. */
  #relaxed = 1;
  readonly #swayPhase: number;
  #viewTarget: GroundPoint;
  #viewDistance: number;
  readonly azimuth: number;
  readonly #random: () => number;
  readonly #scale: number;
  readonly #surface: IHandSurface;

  constructor({ start, azimuth = 0, random = Math.random, scale = 1, surface = flatSurface() }: ICursorHandOptions) {
    this.azimuth = azimuth;
    this.#random = random;
    this.#scale = scale;
    this.#surface = surface;
    this.#swayPhase = random() * Math.PI * 2;
    this.#at = this.#from = start;
    this.#viewTarget = start;
    this.#viewDistance = 260 * scale;
  }

  get at(): GroundPoint {
    return this.#at;
  }

  get moving(): boolean {
    return this.#legs.length > 0;
  }

  /** On the last stretch, close to where it is going. */
  get arriving(): boolean {
    return this.#legs.length === 1 && this.#legTime / this.#legs[0]!.seconds > 0.5;
  }

  get say(): string | null {
    return this.#now < this.#sayUntil ? this.#say : null;
  }

  speak(text: string): void {
    this.#say = text;
    this.#sayUntil = this.#now + SAY_SECONDS;
  }

  /** Adds a glide after the ones already planned. `pace` above 1 is slower. */
  moveTo(to: GroundPoint, rest: number, pace = 1): void {
    const from = this.#legs.at(-1)?.to ?? this.#at;
    const distance = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (distance > OVERSHOOT_FROM * this.#scale) {
      const past = 1 + (5 * this.#scale) / distance;
      this.#legs.push({ to: [from[0] + (to[0] - from[0]) * past, from[1] + (to[1] - from[1]) * past], seconds: this.#glideSeconds(distance) * pace, rest: 0.08 });
      this.#legs.push({ to, seconds: 0.3 * pace, rest });
    } else {
      this.#legs.push({ to, seconds: this.#glideSeconds(distance) * pace, rest });
    }
  }

  /** People rarely hold a mouse still while they think: a small move and a pause. Returns how long it takes. */
  fidget(): number {
    const angle = this.#random() * Math.PI * 2;
    const distance = (8 + this.#random() * 14) * this.#scale;
    this.moveTo([this.#at[0] + Math.cos(angle) * distance, this.#at[1] + Math.sin(angle) * distance], 0.2 + this.#random() * 0.5);
    return this.#legs.reduce((sum, leg) => sum + leg.seconds + leg.rest, 0);
  }

  /** Forget the planned moves and stay here. */
  halt(): void {
    this.#legs = [];
    this.#legTime = 0;
    this.#from = this.#at;
  }

  /** Go exactly where something else takes the hand, such as a crate two people carry. */
  carryTo(at: GroundPoint): void {
    this.halt();
    this.#at = this.#from = at;
  }

  /** `steady` while holding something, which also leans the view in. */
  step(dt: number, steady: boolean): void {
    this.#now += dt;
    if (this.#legs.length) this.#glide(dt);
    this.#relaxed = Math.min(Math.max(this.#relaxed + (steady ? -dt : dt) / STEADY_SECONDS, 0), 1);
    this.#look(dt, steady);
  }

  /** Where the cursor is drawn, in the world. The sway is only shown: actions use the exact spot in `at`. */
  position(): PresencePosition {
    return this.#surface.place(this.shownAt(), 0);
  }

  /** The same as `position`, as a spot on the ground. */
  shownAt(): GroundPoint {
    const sway = SWAY * this.#scale * this.#relaxed * this.#relaxed * (3 - 2 * this.#relaxed);
    const beat = this.#now + this.#swayPhase;
    return [
      this.#at[0] + sway * (Math.sin(beat * 1.3) + 0.4 * Math.sin(beat * 2.9)),
      this.#at[1] + sway * (Math.cos(beat * 0.9) + 0.4 * Math.sin(beat * 2.3)),
    ];
  }

  /** What they are looking at, for anyone who follows them. */
  view(): IPresenceView {
    const [x, z] = this.#viewTarget;
    const flat = this.#viewDistance * 0.82;
    return {
      position: this.#surface.place([x + Math.sin(this.azimuth) * flat, z + Math.cos(this.azimuth) * flat], this.#viewDistance * 0.57),
      target: this.#surface.place(this.#viewTarget, 0),
      up: this.#surface.up(this.#viewTarget),
    };
  }

  /** Far targets take longer, but not in proportion: the way people move a pointer. */
  #glideSeconds(distance: number): number {
    return (0.35 + 0.3 * Math.log2(1 + distance / (10 * this.#scale))) * (0.9 + this.#random() * 0.25);
  }

  #glide(dt: number): void {
    const leg = this.#legs[0]!;
    this.#legTime += dt;
    const t = Math.min(this.#legTime / leg.seconds, 1);
    const eased = t * t * t * (10 + t * (6 * t - 15));
    const dx = leg.to[0] - this.#from[0];
    const dz = leg.to[1] - this.#from[1];
    // A slight arc, like a wrist turning.
    const bow = Math.sin(Math.PI * eased) * 0.07;
    this.#at = t === 1 ? leg.to : [this.#from[0] + dx * eased - dz * bow, this.#from[1] + dz * eased + dx * bow];
    if (this.#legTime < leg.seconds + leg.rest) return;
    this.#legs.shift();
    this.#legTime = 0;
    this.#from = this.#at;
  }

  /** Pans only when the cursor leaves the middle of the view. */
  #look(dt: number, steady: boolean): void {
    const [tx, tz] = this.#viewTarget;
    const dx = this.#at[0] - tx;
    const dz = this.#at[1] - tz;
    const away = Math.hypot(dx, dz);
    const slack = this.#viewDistance * 0.15;
    if (away > slack) {
      const move = (1 - Math.exp(-dt * 1.8)) * (away - slack) / away;
      this.#viewTarget = [tx + dx * move, tz + dz * move];
    }
    this.#viewDistance += ((steady ? 200 : 280) * this.#scale - this.#viewDistance) * (1 - Math.exp(-dt * 0.8));
  }
}

/** Repeatable randomness for timing, so a replay moves the same way twice. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return (state >>> 0) / 2 ** 32;
  };
}
