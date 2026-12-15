import {
  CommandBatch,
  Core,
  MOVE_ZERO,
  STEP_SECONDS,
  World,
} from '@daxur-studios/ribcage';
import { Address, fromFlight, radius } from './habitat';
import { berth, corners, inertial, wrap } from './dock';
import { firstShoe, Shuttle } from './shuttle';

const probe = 0,
  firstFoot = 1;

/** Inertial throw and a co-rotating contact group in one Ribcage world. */
export class Flight {
  readonly world: World;
  readonly shuttle: Shuttle;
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
    return this.world.stateHash.toString(16);
  }

  constructor(
    core: Core,
    readonly scale: number,
    site = berth(),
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
    this.shuttle = new Shuttle(scale);
    this.shuttle.build(cmd,site);
    // Resolve connected components immediately, before the first edit or throw.
    cmd.sendMove([0, 0, 0], [0, 0, 0], [{ node: firstFoot }]);
    this.apply();
    this.launch();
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
    const c = Math.cos(this.spin),
      s = Math.sin(this.spin);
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

  drop() {
    this.shuttle.relaunch(this.batch,this.world,this.site,this.spin);
    this.apply();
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
      [{ node: firstFoot },{node:firstShoe}],
    );
    this.apply();
    this.site = site;
  }

  advance(dt: number) {
    this.remaining = Math.min(this.remaining + dt, 4 * STEP_SECONDS);
    while (this.remaining >= STEP_SECONDS) {
      this.batch.sendMove(
        [0, 0, 0],
        [-STEP_SECONDS * this.omega, 0, 0],
        [{ node: firstFoot },{node:firstShoe}],
      );
      this.shuttle.forces(this.batch,this.site,this.spin+STEP_SECONDS*this.omega,this.omega);
      this.apply();
      this.world.step();
      this.steps++;
      this.shuttle.read(this.world,this.site,this.spin);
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
    this.world.free();
  }
}

export async function loadCore() {
  const response = await fetch('/ribcage/beam_core.wasm');
  if (!response.ok)
    throw new Error('Ribcage WASM unavailable (' + response.status + ')');
  return Core.load(await response.arrayBuffer());
}
