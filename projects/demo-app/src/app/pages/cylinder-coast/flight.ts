import {
  CommandBatch,
  Core,
  MOVE_ZERO,
  STEP_SECONDS,
  World,
} from '@daxur-studios/ribcage';
import { Address, fromFlight, radius } from './habitat';
import { berth, corners, inertial, roof, wrap } from './dock';
import { Shuttle } from './shuttle';
import { Rover } from './rover';

const probe = 0,
  firstFoot = 1;

/** The probe and pinned building ride in inertial space. The contact world
 * is fixed to the roof, with +Y toward the hub and +Z along the spin. */
export class Flight {
  readonly world: World;
  readonly deck: World;
  private readonly initial: Uint8Array;
  readonly vehicle: Shuttle | Rover;
  private readonly group = [{ node: firstFoot }];
  private readonly batch = new CommandBatch();
  private remaining = 0;
  private launched = 0;
  private site: Address;
  get dock() {
    return this.site;
  }
  steps = 0;
  get spin() {
    return this.steps * STEP_SECONDS * this.omega;
  }
  get omega() {
    return Math.sqrt(9.81 / (radius * this.scale));
  }
  get hash() {
    const dock = this.world.stateHash.toString(16);
    return dock + '/' + this.deck.stateHash.toString(16);
  }

  constructor(
    core: Core,
    readonly scale: number,
    site = berth(),
    rails = false,
  ) {
    this.world = new World(core);
    this.site = site;
    const cmd = this.batch;
    cmd.setPlanet({ centre: [0, 0, 0], radius: 1, g0: 0 });
    cmd.addNode(0, -radius * scale, 0, 1, 0.1);
    const points = corners(site).map((p) => inertial(p, 0, scale));
    for (const p of points) cmd.addNode(p.x, p.y, p.z, 0, 0.15);
    // Twelve edges and one diagonal per face. Pinned nodes ride the rotating wall.
    for (let i = 0; i < 8; i++)
      for (let j = i + 1; j < 8; j++) {
        const bits = i ^ j;
        if ((i & bits) !== 0 || bits === 7) continue;
        cmd.addBeam(firstFoot + i, firstFoot + j, {
          rest: points[i].distanceTo(points[j]),
          compliance: 0,
          damping: 0,
          yieldStrain: 1,
          breakStrain: 2,
        });
      }
    // Resolve connected components immediately, before the first edit or throw.
    cmd.sendMove([0, 0, 0], [0, 0, 0], [{ node: firstFoot }]);
    this.apply();
    this.launch();

    this.deck = new World(core);
    this.vehicle = rails ? new Shuttle(scale) : new Rover(scale, site);
    this.vehicle.build(cmd);
    this.applyDeck();
    this.initial = this.deck.save();
    this.vehicle.read(this.deck);
  }

  private applyDeck() {
    const { rejected } = this.deck.apply(this.batch);
    this.batch.clear();
    if (rejected) throw Error('Ribcage rejected a deck command');
  }

  private apply() {
    const { rejected, results } = this.world.apply(this.batch);
    this.batch.clear();
    if (rejected || results[results.length - 1] !== 1)
      throw Error('Ribcage refused the habitat update');
  }

  private launch() {
    const r = radius * this.scale,
      v = r * this.omega,
      up = 66 * Math.sqrt(this.scale);
    // Relaunch from a common direction grid. Platform sin/cos can differ
    // by one bit, which otherwise changes the inertial world's state hash.
    const c = Math.round(Math.cos(this.spin) * 1e12) / 1e12,
      s = Math.round(Math.sin(this.spin) * 1e12) / 1e12;
    const [x, y, z] = this.world.positions();
    this.batch.sendMove(
      [-x, -r * c - y, r * s - z],
      [0, 0, 0],
      [{ node: probe, mode: MOVE_ZERO }],
    );
    this.batch.addForce(
      probe,
      0,
      (up * c + v * s) / STEP_SECONDS,
      (v * c - up * s) / STEP_SECONDS,
    );
    this.apply();
    this.launched = this.steps;
  }

  /** JSON-safe checkpoint for the rover demo, between fixed steps. */
  saveRover() {
    if (!(this.vehicle instanceof Rover)) throw Error('Expected a rover');
    return {
      scale: this.scale,
      site: { ...this.site },
      steps: this.steps,
      remaining: this.remaining,
      launched: this.launched,
      world: Array.from(this.world.save()),
      deck: Array.from(this.deck.save()),
      rover: this.vehicle.save(),
    };
  }

  /** Load both worlds into a fresh flight, including the driver's state. */
  static restoreRover(core: Core, saved: ReturnType<Flight['saveRover']>) {
    const flight = new Flight(core, saved.scale, { ...saved.site });
    try {
      flight.world.load(Uint8Array.from(saved.world));
      flight.deck.load(Uint8Array.from(saved.deck));
      flight.steps = saved.steps;
      flight.remaining = saved.remaining;
      flight.launched = saved.launched;
      if (!(flight.vehicle instanceof Rover)) throw Error('Expected a rover');
      flight.vehicle.restore(saved.rover, flight.deck);
      return flight;
    } catch (error) {
      flight.dispose();
      throw error;
    }
  }

  drop() {
    this.deck.load(this.initial);
    this.vehicle.reset();
    this.vehicle.read(this.deck);
  }

  /** A single rigid rotation around X followed by translation along the new wall normal. */
  moveDock(site: Address) {
    const angle = wrap(site.s - this.site.s) / radius;
    const dh = (site.h - this.site.h) * this.scale;
    const a = site.s / radius + this.spin;
    this.batch.sendMove(
      [
        (site.x - this.site.x) * this.scale,
        dh * Math.cos(a),
        -dh * Math.sin(a),
      ],
      [-angle, 0, 0],
      this.group,
    );
    this.apply();
    this.site = site;
    if (this.vehicle instanceof Rover) this.vehicle.relocate(site);
  }

  advance(dt: number, rate: 1 | 20 = 1) {
    // Bound catch-up even in time lapse. Never enlarge a Ribcage step.
    this.remaining = Math.min(
      this.remaining + dt * rate,
      (rate === 1 ? 4 : 32) * STEP_SECONDS,
    );
    while (this.remaining >= STEP_SECONDS) {
      this.batch.sendMove(
        [0, 0, 0],
        [-STEP_SECONDS * this.omega, 0, 0],
        this.group,
      );
      this.apply();
      this.world.step();

      this.vehicle.controls(this.batch);
      this.applyDeck();
      this.deck.stepInFrame({
        pivot: [0, (radius - this.site.h - roof) * this.scale, 0],
        omega: [-this.omega, 0, 0],
        alpha: [0, 0, 0],
        residual: [0, 0, 0],
      });
      this.vehicle.read(this.deck);
      this.steps++;
      this.remaining -= STEP_SECONDS;
      if (this.steps - this.launched > 2 && this.address().h <= 0)
        this.launch();
    }
    return this.address();
  }

  address() {
    const [x, y, z] = this.world.positions();
    return fromFlight(x, y, z, this.spin, this.scale);
  }
  dispose() {
    this.deck.free();
    this.world.free();
  }
}

export async function loadCore() {
  const response = await fetch('/ribcage/beam_core.wasm');
  if (!response.ok)
    throw new Error('Ribcage WASM unavailable (' + response.status + ')');
  return Core.load(await response.arrayBuffer());
}
