import {
  addHuman,
  CommandBatch,
  Core,
  restArms,
  World,
  type Walker,
} from '@daxur-studios/ribcage';
import { GroundWindow, ring, Route } from './route';
import { roof } from './dock';

/** Use the rover's fine collision grid on the opposite shore. Keep human
 * dimensions in metres, including at the future habitat size. */
export class Pedestrian {
  readonly world: World;
  readonly body: Walker;
  readonly ground = new GroundWindow();
  readonly batch = new CommandBatch();
  positions: Float64Array;
  heading = 0;
  walking = true;
  turn = 0;
  step = 0;
  x = 0;
  y = 0;
  z = 0;
  distance = 0;
  get origin() {
    const { site } = this.route;
    return { ...site, s: site.s + this.ground.station, h: site.h + roof };
  }
  constructor(
    core: Core,
    readonly scale: number,
    readonly route: Route,
  ) {
    const b = this.batch,
      w = (this.world = new World(core));
    this.ground.station = ring / 2;
    this.ground.prepare(b, route, scale, 0, 0, 0);
    this.apply();
    const { offset, normal } = core.groundSample(w.host, 0, 0, 0);
    this.body = addHuman(
      b,
      { node: 0, segment: 0, joint: 0, character: 0 },
      { x: 0, y: offset / normal[1] + 0.04, z: 0 },
      { hipAmp: 0.52, kneeAmp: 1.05, stride: 1.34 },
    );
    restArms(b, this.body);
    b.setContact(0.8, 2);
    this.apply();
    this.positions = w.positions();
    this.read();
  }
  private apply() {
    if (this.world.apply(this.batch).rejected)
      throw Error('Walker command rejected');
    this.batch.clear();
  }
  private read() {
    const p = (this.positions = this.world.positions());
    const middle = (axis: number) => (p[axis] + p[21 + axis]) / 2;
    this.x = middle(0);
    this.y = middle(1);
    this.z = middle(2);
  }
  advance(omega: number) {
    const station = this.ground.station,
      oldX = this.x,
      oldZ = this.z;
    this.ground.prepare(
      this.batch,
      this.route,
      this.scale,
      this.x / this.scale,
      this.y / this.scale,
      this.z / this.scale,
    );
    if (this.step >= 45) {
      this.heading += this.turn * 0.019;
      this.batch.setCharacterMove(
        0,
        Math.sin(this.heading),
        0,
        Math.cos(this.heading),
        this.walking ? 1.05 : 0,
      );
    }
    this.apply();
    this.world.stepInFrame({
      pivot: [0, this.route.axis * this.scale, 0],
      omega: [-omega, 0, 0],
      alpha: [0, 0, 0],
      residual: [0, 0, 0],
    });
    this.step++;
    this.read();
    if (station === this.ground.station)
      this.distance += Math.hypot(this.x - oldX, this.z - oldZ);
  }
  dispose() {
    this.world.free();
  }
}
