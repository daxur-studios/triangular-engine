import { Component, DestroyRef, inject, signal } from '@angular/core';
import { Color, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { EngineModule, EngineService } from 'triangular-engine';
import {
  describeRendererGpu,
  TestRunnerComponent,
  type TestRunAdapter,
  type TestSuite,
} from 'triangular-engine/testing';
import { Hull, shells, sizes, hoopMPa } from './hull';
import { ActorView, actorSite } from './actor-view';
import { Airplane, type Exercise } from './airfield';
import { Boat, type Waterway } from './boat';
import { Pedestrian } from './pedestrian';
import { Coast } from './coast';
import { Flight, loadCore } from './flight';
import { berth, local, onShell, wrap } from './dock';
import { apron, carriage, DockView } from './dock-view';
import { Rover } from './rover';
import { RoverView } from './rover-view';
import { SoaringView } from './soaring-view';
import { dx, dz, halfLength, halfWrap, project, radius, site } from './habitat';

const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const ease = (v: number) => v * v * (3 - 2 * v);
type View =
  | 'Exterior'
  | 'Section'
  | 'Follow'
  | 'End'
  | 'Bay'
  | 'Crossing'
  | 'Dock'
  | 'Ride'
  | 'Grove'
  | 'Sky';

@Component({
  selector: 'app-cylinder-coast',
  imports: [EngineModule, TestRunnerComponent],
  providers: [
    EngineService.provide({
      showFPS: true,
      gpuTiming: true,
      preferredRenderer: 'webgpu',
      webGpuRendererParameters: {
        antialias: false,
        trackTimestamp: true,
        reversedDepthBuffer: true,
      },
    }),
  ],
  host: {
    class: 'flex-page',
    '(window:keydown)': 'key($event,true)',
    '(window:keyup)': 'key($event,false)',
    '(window:blur)': 'releaseKeys()',
  },
  templateUrl: './cylinder-coast.html',
  styleUrl: './cylinder-coast.scss',
})
export class CylinderCoastComponent {
  readonly engine = inject(EngineService);
  readonly testing = new URLSearchParams(location.search).has('testSuite');
  readonly ready = signal(false);
  readonly busy = signal(false);
  private readonly destroy = inject(DestroyRef);
  readonly coast = new Coast();
  readonly hull = new Hull();
  readonly shells = shells;
  readonly sizes = sizes;
  readonly hoop = hoopMPa;
  readonly design = signal(0);
  readonly waterway = signal<Waterway>('Lake');
  readonly flowOn = signal(true);
  readonly activity = signal<'Vehicle' | 'Walk' | 'Plane' | 'Boat'>('Vehicle');
  readonly info = signal('');
  readonly walking = signal(true);
  readonly pilot = signal(true);
  readonly exercise = signal<Exercise>('Runway');
  readonly instruments = signal('');
  readonly power = signal(0);
  readonly limitedPower = signal<number | null>(null);
  actorView?: ActorView;
  get inspecting() {
    return this.mode() === 'Exterior' || this.mode() === 'Section';
  }
  readonly details = signal(
    !this.testing && !new URLSearchParams(location.search).has('bare'),
  );
  readonly air = signal(true);
  readonly strength = signal(1);
  readonly cycle = signal(false);
  readonly playing = signal(false);
  readonly hour = signal(16);

  toggleCycle() {
    this.cycle.update((active) => !active);
    this.playing.set(this.cycle());
  }

  setHour(t: number) {
    this.playing.set(false);
    this.hour.set(t);
  }
  readonly clouds = signal(true);
  readonly water = signal(true);
  readonly models = signal(true);
  readonly showThermals = signal(true);
  readonly soaringView = new SoaringView();
  readonly airflow = signal('');
  readonly forestStats = signal('');
  readonly flat = signal(0);
  readonly scale = signal(1);
  readonly status = signal('Preparing the coast…');
  readonly error = signal('');
  readonly stats = signal('');
  readonly pin = signal('');
  readonly mode = signal<View>(
    new URLSearchParams(location.search).has('grove')
      ? 'Grove'
      : new URLSearchParams(location.search).has('hull')
        ? 'Exterior'
        : 'End',
  );
  readonly seam = signal(0);
  readonly telemetry = signal('');
  readonly direction = signal<-1 | 0 | 1>(0);
  readonly rails = signal(false);
  readonly steering = signal(0);
  readonly assisted = signal(false);
  readonly fast = signal(false);
  readonly roverView = new RoverView(this.coast.bend, this.coast.weather);
  private readonly keys = new Set<string>();
  readonly carView = new DockView(this.coast.bend, this.coast.weather);
  get shift() {
    return (this.seam() * halfWrap) / 180;
  }
  private lastStep = -1;
  private lastSite?: ReturnType<typeof berth>;
  private lastShift = -1;
  readonly dockView = new DockView(this.coast.bend, this.coast.weather);
  readonly selected = signal(false);
  readonly dockLabel = signal('');
  private focus = berth();
  private readonly caster = new Raycaster();
  private grab?: {
    pointer: number;
    h: number;
    dx: number;
    ds: number;
    distance: number;
  };
  readonly reference = signal(false);
  private readonly core = loadCore();
  flight?: Flight;
  frames = 0;
  cpu = 0;
  private last = 0;
  private zoom = 1;
  private turn = 0;
  private tilt = 0;
  private tourStart = 0;
  private animation?: { start: number; from: number; to: number };
  private intervals: number[] = [];
  private drag?: { x: number; y: number; turn: number; tilt: number };

  constructor() {
    const engine = this.engine;
    engine.scene.background = new Color('#061326');
    engine.scene.add(this.hull.section, this.hull.stars);
    this.hull.section.add(
      this.coast.root,
      this.dockView.mesh,
      this.carView.mesh,
      this.roverView.root,
      this.soaringView.mesh,
    );
    this.carView.mesh.visible = this.roverView.root.visible = false;
    this.resetFlight();
    this.describePin();
    const frame = engine.beforeRender$.subscribe(() => this.frame());
    const renders = engine.renderComplete$.subscribe(() => {
      if (this.flight) this.frames++;
      if (
        this.testing &&
        !this.ready() &&
        this.frames > 30 &&
        this.coast.visible &&
        engine.renderer.domElement.isConnected &&
        engine.renderer.domElement.clientWidth &&
        engine.renderer.domElement.clientHeight
      )
        this.ready.set(true);
    });
    const errors = engine.error$.subscribe((e) => {
      if (e.phase !== 'gpuTiming') this.error.set(String(e.error));
    });
    this.destroy.onDestroy(() => {
      frame.unsubscribe();
      renders.unsubscribe();
      errors.unsubscribe();
      this.actorView?.dispose();
      this.soaringView.dispose();
      this.hull.dispose();
      this.flight?.dispose();
      this.dockView.dispose();
      this.carView.dispose();
      this.roverView.dispose();
      this.coast.dispose();
    });
  }

  async resetFlight() {
    try {
      const core = await this.core;
      if (this.destroy.destroyed) return;
      const previous = this.flight;
      this.flight = new Flight(
        core,
        this.scale(),
        previous?.dock,
        this.rails(),
      );
      this.carView.mesh.visible = this.rails();
      this.assisted.set(false);
      this.roverView.root.visible = !this.rails();
      this.keys.clear();
      this.steering.set(0);
      this.direction.set(0);
      this.lastStep = -1;
      previous?.dispose();
      this.showDock();
      if (this.activity() !== 'Vehicle') this.play(this.activity(), false);
      this.status.set('');
      this.describePin();
    } catch (e) {
      this.status.set(String(e));
    }
  }
  sortie(exercise: Exercise) {
    this.exercise.set(exercise);
    this.play('Plane');
  }
  launch(site: Waterway) {
    this.waterway.set(site);
    this.water.set(true);
    this.play('Boat');
  }
  toggleFlow() {
    const a = this.actorView?.actor;
    if (a instanceof Boat) this.flowOn.set((a.flowing = !a.flowing));
  }
  play(activity: 'Vehicle' | 'Walk' | 'Plane' | 'Boat', focus = true) {
    const flight = this.flight;
    if (!flight) return;
    if (activity !== 'Vehicle' && !(flight.vehicle instanceof Rover)) {
      this.activity.set(activity);
      this.rails.set(false);
      if (focus) this.view('Follow');
      void this.resetFlight();
      return;
    }
    this.actorView?.dispose();
    this.actorView = undefined;
    this.releaseKeys();
    this.drive(0);
    this.fast.set(false);
    this.activity.set(activity);
    if (activity === 'Vehicle') {
      if (focus) this.view('Ride');
      return;
    }
    if (!(flight.vehicle instanceof Rover)) return;
    this.flowOn.set(true);
    const actor =
      activity === 'Boat'
        ? new Boat(flight.deck.core, this.scale(), this.waterway())
        : activity === 'Walk'
          ? new Pedestrian(flight.deck.core, this.scale(), flight.vehicle.route)
          : new Airplane(
              flight.deck.core,
              this.scale(),
              flight.vehicle.route,
              this.exercise(),
            );
    this.actorView = new ActorView(this.coast, actor);
    this.actorView.update(this.shift);
    this.hull.section.add(this.actorView.root);
    this.walking.set(true);
    this.pilot.set(true);
    this.power.set(0);
    this.limitedPower.set(null);
    if (focus) this.view('Follow');
  }
  walk() {
    const a = this.actorView?.actor;
    if (a instanceof Pedestrian) this.walking.set((a.walking = !a.walking));
  }
  manual(power = this.power()) {
    const a = this.actorView?.actor;
    if (!(a instanceof Airplane) || a.exercise === 'Drop' || a.impact) return;
    if (a.auto) a.heading = a.yaw;
    this.pilot.set((a.auto = false));
    this.power.set(power);
    a.throttle = power / 100;
    this.inputs();
  }
  private inputs() {
    const a = this.actorView?.actor;
    const axis = (left: string, right: string) =>
      +this.keys.has(right) - +this.keys.has(left);
    if (a instanceof Boat) {
      a.throttle = axis('s', 'w');
      a.helm = axis('a', 'd');
    } else if (a instanceof Pedestrian) {
      a.turn = axis('d', 'a');
      if (this.keys.has('w') || this.keys.has('s'))
        this.walking.set((a.walking = this.keys.has('w')));
    } else if (a instanceof Airplane) {
      a.pitchInput = axis('w', 's');
      // Looking along aircraft +Z with +Y up, screen right is -X.
      a.roll = axis('d', 'a');
      a.rudder = axis('e', 'q');
      if (!a.auto) a.brake = this.keys.has(' ');
    }
  }
  environment() {
    const renderer = this.engine.renderer,
      canvas = renderer.domElement;
    return {
      ...describeRendererGpu(
        renderer as Parameters<typeof describeRendererGpu>[0],
      ),
      width: canvas.width,
      height: canvas.height,
      dpr: devicePixelRatio,
      instances: this.coast.town.count,
    };
  }
  scrub(f: number) {
    this.animation = undefined;
    if (this.inspecting) this.view('End');
    this.flat.set(clamp(f));
    if (this.mode() === 'Crossing') this.view('End');
  }
  unfold(to: number) {
    if (this.inspecting) this.view('End');
    if (this.mode() === 'Crossing') this.view('End');
    this.animation = { start: performance.now(), from: this.flat(), to };
  }
  placeCut(centre: boolean) {
    if (!this.flight) return;
    const a = this.actorView?.actor;
    const s =
      (a ? actorSite(a, a.x, a.y, a.z) : this.flight.dock).s +
      (centre ? 0 : halfWrap);
    this.seam.set(((((s / halfWrap) * 180) % 360) + 360) % 360);
    if (!this.actorView && this.mode() !== 'Ride') this.view('Dock');
  }
  land() {
    this.flight?.drop();
    this.fast.set(false);
    this.assisted.set(false);
    this.keys.clear();
    this.steering.set(0);
    this.direction.set(0);
    this.lastStep = -1;
    this.view('Ride');
  }
  lap() {
    const v = this.flight?.vehicle;
    if (!(v instanceof Rover)) return;
    if (v.assist) {
      this.drive(0);
      return;
    }
    this.land();
    v.assist = true;
    this.assisted.set(true);
  }
  drive(direction: -1 | 0 | 1) {
    if (this.flight) {
      const v = this.flight.vehicle;
      if (v instanceof Rover && v.assist) this.steer(0);
      this.flight.vehicle.drive = direction;
      this.direction.set(direction);
    }
  }
  steer(value: number) {
    const rover = this.flight?.vehicle;
    if (rover instanceof Rover) {
      rover.assist = false;
      this.steering.set(value);
      rover.steer = -value;
    }
  }
  key(event: KeyboardEvent, down: boolean) {
    const key = event.key.toLowerCase();
    if (
      this.actorView &&
      !this.busy() &&
      ['a', 'd', 'w', 's', 'q', 'e', ' '].includes(key)
    ) {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (
        key === ' ' &&
        event.target instanceof HTMLButtonElement &&
        this.pilot()
      )
        return;
      event.preventDefault();
      if (down) {
        this.keys.add(key);
        if (this.activity() === 'Plane' && this.pilot()) this.manual();
      } else this.keys.delete(key);
      this.inputs();
      return;
    }
    if (this.busy() || this.rails() || !['a', 'd', 'w', 's'].includes(key))
      return;
    if (
      down &&
      (event.ctrlKey || event.metaKey || event.altKey || event.repeat)
    )
      return;
    if (!down && !this.keys.has(key)) return;
    if (down) this.keys.add(key);
    else this.keys.delete(key);
    if (key === 'a' || key === 'd')
      this.steer(+this.keys.has('d') - +this.keys.has('a'));
    else this.drive(this.keys.has('w') ? 1 : this.keys.has('s') ? -1 : 0);
  }
  releaseKeys() {
    if (this.actorView) {
      this.keys.clear();
      this.inputs();
      return;
    }
    if (this.keys.has('a') || this.keys.has('d')) this.steer(0);
    if (this.keys.has('w') || this.keys.has('s')) this.drive(0);
    this.keys.clear();
  }
  view(mode: View) {
    this.cancel();
    if (mode === 'Dock' && this.flight) this.focus = this.flight.dock;
    this.mode.set(mode);
    if (this.inspecting) {
      this.animation = undefined;
      this.flat.set(0);
    }
    this.zoom = 1;
    this.turn = this.tilt = 0;
    if (mode === 'Crossing') {
      this.animation = undefined;
      this.flat.set(0);
      this.tourStart = performance.now();
    }
  }

  private frame() {
    const start = performance.now(),
      camera = this.engine.camera$.value;
    if (!(camera instanceof PerspectiveCamera) || !this.flight) return;
    const dt = this.last ? (start - this.last) / 1000 : 0;
    this.last = start;
    const before = this.flight.steps;
    const address = this.flight.advance(
      dt,
      this.flight.vehicle instanceof Rover &&
        this.flight.vehicle.assist &&
        this.fast()
        ? 20
        : 1,
    );
    const actor = this.actorView?.actor;
    if (actor) {
      const previousStep = actor.step;
      for (let i = before; i < this.flight.steps; i++)
        actor.advance(this.flight.omega);
      if (
        this.lastShift !== this.shift ||
        previousStep !== actor.step ||
        !actor.step
      )
        this.actorView!.update(this.shift);
      if (actor instanceof Airplane) {
        if (actor.flow) {
          const f = actor.flow;
          this.airflow.set(`Air rise ${f.rise >= 0 ? '+' : ''}${f.rise.toFixed(1)} m/s · Thermal ${Math.round(f.distance)} m away · Axial wind ${f.axial.toFixed(1)} m/s`);
        }
        this.limitedPower.set(
          !actor.auto && !actor.impact && actor.delivered < actor.throttle
            ? Math.round(actor.delivered * 100)
            : null,
        );
        if (actor.auto) this.power.set(Math.round(actor.throttle * 100));
        this.instruments.set(
          actor.broken
            ? actor.broken +
                (actor.broken === 1 ? ' beam broken · ' : ' beams broken · ') +
                Math.abs(actor.sink).toFixed(1) +
                ' m/s sink'
            : 'Heading ' +
                (Math.round(360 - actor.yaw) % 360) +
                '° · Bank ' +
                (-actor.bank).toFixed(0) +
                '° · ' +
                (actor.vertical >= 0 ? '+' : '') +
                actor.vertical.toFixed(1) +
                ' m/s',
        );
        this.info.set(
          (actor.impact
            ? actor.paused
              ? 'Impact · paused'
              : 'Impact'
            : actor.outside
              ? 'Flight limit · paused'
              : actor.exercise === 'Drop'
                ? 'Drop test'
                : actor.stopped
                  ? 'Stopped'
                  : actor.touchdown
                    ? 'Rollout'
                    : actor.takeoff
                      ? 'Flying'
                      : 'Takeoff') +
            ' · ' +
            actor.horizontal.toFixed(1) +
            ' m/s · ' +
            Math.max(0, actor.clearance).toFixed(1) +
            ' m clear',
        );
      } else if (actor instanceof Boat) {
        this.info.set(actor.region + ' · ' +
          (actor.throttle > 0 ? 'Ahead' : actor.throttle < 0 ? 'Reverse' : 'Neutral') +
          ' ' + actor.speed.toFixed(1) + ' m/s · Flow ' + actor.current.toFixed(2) +
          ' m/s · ' + (actor.clearance < 0.04 ? 'Aground' :
            actor.clearance.toFixed(1) + ' m clear'));
      } else
        this.info.set(
          (actor.walking ? 'Walking' : 'Standing') +
            ' · ' +
            actor.distance.toFixed(1) +
            ' m',
        );
    }
    this.hull.update(this.mode(), this.design(), this.shift, this.flight.spin);
    const show = this.mode() !== 'Exterior';
    this.soaringView.mesh.visible = show && actor instanceof Airplane && actor.exercise === 'Soar' && this.showThermals();
    if (this.soaringView.mesh.visible) this.soaringView.update(this.flat(), this.shift, this.scale());
    this.coast.root.visible = this.dockView.mesh.visible = show;
    this.coast.marker.visible =
      this.coast.pin.visible =
      this.coast.probe.visible =
        !actor && !this.inspecting;
    if (this.actorView) this.actorView.root.visible = show;
    this.carView.mesh.visible = show && this.rails();
    this.roverView.root.visible = show && !this.rails();
    const anim = this.animation;
    if (anim) {
      const t = clamp((start - anim.start) / 3200);
      this.flat.set(anim.from + (anim.to - anim.from) * ease(t));
      if (t === 1) this.animation = undefined;
    }
    this.pose(camera, this.flat(), start);
    const { dock, steps, vehicle } = this.flight;
    this.coast.fit(vehicle instanceof Rover ? vehicle.route : undefined);
    if (vehicle instanceof Rover && (vehicle.assist || this.assisted())) {
      this.assisted.set(vehicle.assist);
      this.direction.set(vehicle.drive);
      this.steering.set(-vehicle.steer);
    }
    this.dockView.update(
      dock,
      this.flat(),
      this.selected(),
      this.shift,
      this.rails() ? undefined : apron,
    );
    if (
      this.lastStep !== steps ||
      this.lastSite !== dock ||
      this.lastShift !== this.shift
    ) {
      if (vehicle instanceof Rover)
        this.roverView.update(vehicle, dock, this.shift);
      else
        this.carView.update(
          dock,
          this.flat(),
          false,
          this.shift,
          carriage(vehicle),
        );
      this.lastSite = dock;
      this.lastStep = steps;
      this.lastShift = this.shift;
      if (steps % 4 === 0 || !this.telemetry()) {
        this.telemetry.set(
          (vehicle.landed
            ? vehicle.contacts +
              (vehicle instanceof Rover ? '/4 tyres down' : '/4 contacts')
            : 'Landing') +
            ' · ' +
            vehicle.speed.toFixed(1) +
            ' m/s · ' +
            (vehicle instanceof Rover
              ? (vehicle.offDeck ? 'Coast ' : 'Dock ') +
                ((vehicle.distance * 180) / halfWrap).toFixed(1) +
                '°'
              : Math.round(vehicle.centre.z * this.scale()) + ' m'),
        );
      }
    }
    if (this.playing()) this.hour.set((this.hour() + dt * 0.4) % 24);
    this.coast.weather.atmosphere.density.value = this.strength();
    this.coast.weather.atmosphere.setTime(
      this.hour(),
      this.details() && this.cycle(),
    );
    if (show)
      this.coast.environment(
        this.engine.renderer as WebGPURenderer,
        camera,
        this.flat(),
        this.shift,
        dock,
        this.details(),
        this.air(),
        this.clouds(),
        this.water(),
        this.models(),
      );
    if (show)
      this.coast.update(
        camera,
        this.engine.renderer.domElement.height,
        this.flat(),
        address,
        this.reference(),
        this.shift,
        actor instanceof Boat,
      );
    if (this.mode() === 'Section') this.coast.weather.hideSky();
    this.cpu = performance.now() - start;
    if (dt) this.intervals.push(dt * 1000);
    if (this.intervals.length >= 30) {
      const p95 = this.intervals.sort((a, b) => a - b)[28];
      this.intervals = [];
      const woods = this.coast.woods;
      this.forestStats.set(
        woods.submitted.toLocaleString() +
          ' near · ' +
          woods.count.toLocaleString() +
          ' on map',
      );
      this.stats.set(
        p95.toFixed(1) +
          ' ms p95  ·  ' +
          (show ? this.coast.visible : 0) +
          ' patches  ·  ' +
          (show ? this.coast.fine : 0) +
          ' fine',
      );
      this.status.set(
        'Spin ' +
          (((this.flight.spin * 180) / Math.PI) % 360).toFixed(1) +
          '°   /   Probe ' +
          Math.round(address.h * this.scale()) +
          ' m',
      );
    }
  }

  private pose(camera: PerspectiveCamera, f: number, now: number) {
    camera.near = 3;
    camera.far = 160000;
    camera.fov = 52;
    const target = new Vector3();
    const lift = clamp(
      125 / this.engine.renderer.domElement.clientHeight,
      0.09,
      0.22,
    );
    if (this.inspecting) {
      const yaw = this.turn + 0.58,
        pitch = clamp(
          this.tilt + (this.mode() === 'Section' ? 0.95 : 0.37),
          -1.52,
          1.52,
        );
      target.set(0, radius, 0);
      camera.up.set(0, 1, 0);
      camera.position
        .set(
          Math.sin(yaw) * Math.cos(pitch),
          Math.sin(pitch),
          Math.cos(yaw) * Math.cos(pitch),
        )
        .multiplyScalar(Math.max(33200, 46100 / camera.aspect) * this.zoom)
        .add(target);
      this.hull.stars.position.copy(camera.position);
      camera.far = Math.max(160000, camera.position.length() + 26000);
    } else if (this.mode() === 'Follow' && this.actorView) {
      const a = this.actorView.actor,
        plane = a instanceof Airplane,
        drop = plane && a.exercise === 'Drop';
      const p = actorSite(a, a.x, a.y, a.z),
        s = wrap(p.s - this.shift);
      project({ ...p, s }, f, target);
      const pitch = clamp(
        (drop ? 0.13 : plane ? 0.21 : a instanceof Boat ? 0.32 : 0.105) + this.tilt + f * 0.86,
        0.04,
        1.55,
      );
      const look = new Vector3(0, Math.sin(pitch), Math.cos(pitch));
      camera.up.set(0, Math.cos(pitch), -Math.sin(pitch));
      for (const v of [look, camera.up]) {
        v.applyAxisAngle(
          new Vector3(0, 1, 0),
          this.turn +
            (plane
              ? -Math.PI / 2 +
                (drop ? 0.98 : 0.37) +
                ((a.impact ? a.heading : a.yaw) * Math.PI) / 180
              : Math.PI + a.heading + (a instanceof Boat ? 0.17 : 0.62)),
        );
        v.applyAxisAngle(new Vector3(1, 0, 0), (-(1 - f) * s) / radius);
      }
      camera.near = (plane ? 0.25 : 0.025) / a.scale;
      camera.position
        .copy(target)
        .addScaledVector(
          look,
          ((drop ? 34 : plane ? 55 : a instanceof Boat ? 13 : 5.4) * this.zoom) / a.scale,
        );
    } else if (this.mode() === 'Crossing') {
      const progress = clamp((now - this.tourStart) / 16000);
      const t = (1 - Math.cos(2 * Math.PI * progress)) / 2;
      // Roll continuously instead of computing up from a zero radius at the axis.
      camera.position.set(3200, 650 + (2 * radius - 1300) * t, 0);
      target.set(0, 350 + (2 * radius - 700) * t, 0);
      camera.up.set(0, Math.cos(Math.PI * t), Math.sin(Math.PI * t));
      if (progress === 1) this.view('Bay');
    } else if (this.mode() === 'Sky') {
      const s = wrap(-600 - this.shift),
        angle = ((1 - f) * s) / radius;
      const pitch = clamp(0.86 + this.tilt, -0.4, Math.PI / 2);
      const look = new Vector3(0, Math.sin(pitch), Math.cos(pitch));
      camera.up.set(0, Math.cos(pitch), -Math.sin(pitch));
      for (const v of [look, camera.up]) {
        v.applyAxisAngle(new Vector3(0, 1, 0), this.turn - 0.6);
        v.applyAxisAngle(new Vector3(1, 0, 0), -angle);
      }
      project({ x: 2200, s, h: 110 }, f, camera.position);
      target.copy(camera.position).add(look);
      camera.fov = 75;
    } else if (this.mode() === 'Grove') {
      const s = wrap(-600 - this.shift),
        angle = ((1 - f) * s) / radius;
      const pitch = clamp(0.19 + f * 1.14 + this.tilt, -0.5, Math.PI / 2);
      const look = new Vector3(0, Math.sin(pitch), Math.cos(pitch));
      camera.up.set(0, Math.cos(pitch), -Math.sin(pitch));
      for (const v of [look, camera.up]) {
        v.applyAxisAngle(new Vector3(0, 1, 0), this.turn + 0.32);
        v.applyAxisAngle(new Vector3(1, 0, 0), -angle);
      }
      project({ x: 2200, s, h: 55 }, f, target);
      camera.position.copy(target).addScaledVector(look, 610 * this.zoom);
    } else if (this.mode() === 'Dock' || this.mode() === 'Ride') {
      // Fix the camera to the chosen site, so moving the dock doesn't chase the cursor.
      const ride = this.mode() === 'Ride';
      const { dock, vehicle } = this.flight!;
      const rover = ride && vehicle instanceof Rover ? vehicle : undefined;
      if (rover) camera.near = 0.45;
      const p = ride
        ? local(
            rover?.origin ?? dock,
            vehicle.centre.x,
            vehicle.centre.y + (rover ? 1 : 8),
            vehicle.centre.z,
          )
        : { ...this.focus, h: this.focus.h + 110 };
      const s = wrap(p.s - this.shift);
      project({ ...p, s }, f, target);
      const angle = ((1 - f) * s) / radius;
      const pitch = clamp(
        (ride ? 0.42 + f * 0.91 : 1.06 + f * 0.5) + this.tilt,
        0.12,
        Math.PI / 2,
      );
      const look = new Vector3(0, Math.sin(pitch), Math.cos(pitch));
      camera.up.set(0, Math.cos(pitch), -Math.sin(pitch));
      for (const v of [look, camera.up]) {
        v.applyAxisAngle(
          new Vector3(0, 1, 0),
          this.turn + (rover ? Math.PI + rover.heading : ride ? 2.25 : 0.35),
        );
        v.applyAxisAngle(new Vector3(1, 0, 0), -angle);
      }
      camera.position
        .copy(target)
        .addScaledVector(
          look,
          (rover ? 88 + 50 * f : ride ? 340 : 2900) * this.zoom,
        );
    } else {
      const bay = this.mode() === 'Bay';
      const yaw =
        ((1 - ease(clamp((f - 0.22) / 0.78))) * Math.PI) / 2 + this.turn;
      const pitch = clamp(
        (bay ? 0.165 : 0) + f * (Math.PI / 2 - (bay ? 0.165 : 0)) + this.tilt,
        -1.55,
        Math.PI / 2,
      );
      if (bay) target.set(0, 180, 0);
      else target.set(0, project({ x: 0, s: halfWrap, h: 0 }, f).y / 2, 0);
      const sy = Math.sin(yaw),
        cy = Math.cos(yaw),
        sp = Math.sin(pitch),
        cp = Math.cos(pitch);
      camera.up.set(-sy * sp, cp, -cy * sp);
      const eye = new Vector3(sy * cp, sp, cy * cp);
      const right = new Vector3(cy, 0, -sy);
      let distance = 3350 + f * 1800;
      if (!bay) {
        // Fit both end arcs through the whole sweep, including the near lip.
        const p = new Vector3();
        for (const x of [-halfLength, halfLength])
          for (let j = -24; j <= 24; j++) {
            project({ x, s: (halfWrap * j) / 24, h: 0 }, f, p).sub(target);
            distance = Math.max(
              distance,
              p.dot(eye) +
                (2.1 / (0.94 - 2 * lift)) *
                  Math.max(
                    Math.abs(p.dot(camera.up)),
                    Math.abs(p.dot(right)) / camera.aspect,
                  ),
            );
          }
      }
      camera.position
        .copy(eye)
        .multiplyScalar(distance * this.zoom)
        .add(target);
    }
    camera.lookAt(target);
    camera.setViewOffset(
      camera.aspect,
      1,
      0,
      this.inspecting
        ? 0.05
        : this.mode() === 'Follow' ||
            this.mode() === 'End' ||
            this.mode() === 'Dock' ||
            this.mode() === 'Ride'
          ? lift
          : 0,
      camera.aspect,
      1,
    );
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  wheel(event: WheelEvent) {
    if (this.busy() || this.grab) return;
    if (!(event.target instanceof HTMLCanvasElement)) return;
    event.preventDefault();
    this.zoom = clamp(this.zoom * Math.exp(event.deltaY * 0.001), 0.12, 2);
  }
  private aim(event: PointerEvent) {
    const rect = this.engine.renderer.domElement.getBoundingClientRect();
    this.caster.setFromCamera(
      new Vector2(
        (2 * (event.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (event.clientY - rect.top)) / rect.height,
      ),
      this.engine.camera,
    );
    return this.caster;
  }
  private showDock() {
    const flight = this.flight!;
    const { x, s } = flight.dock;
    const vessel = flight.world.vessels().nodeVessel[1];
    const km = (v: number) => ((v * this.scale()) / 1000).toFixed(2);
    this.dockLabel.set(
      'Ribcage #' + vessel + ' · ' + km(x) + ' / ' + km(s) + ' km',
    );
    this.dockView.update(
      flight.dock,
      this.flat(),
      this.selected(),
      this.shift,
      this.rails() ? undefined : apron,
    );
  }
  resetDock() {
    if (!this.flight) return;
    this.flight.moveDock(berth(0, this.shift - halfWrap));
    this.selected.set(true);
    this.showDock();
    this.view('Dock');
  }
  down(event: PointerEvent) {
    if (this.busy() || !this.flight || !event.isPrimary || event.button !== 0)
      return;
    if (!(event.target instanceof HTMLCanvasElement)) return;
    event.target.setPointerCapture(event.pointerId);
    const hit = this.dockView.pick(this.aim(event));
    if (
      hit &&
      !this.inspecting &&
      !this.actorView &&
      this.mode() !== 'Crossing' &&
      this.mode() !== 'Ride'
    ) {
      this.animation = undefined;
      this.selected.set(true);
      const site = this.flight.dock;
      this.grab = {
        pointer: event.pointerId,
        h: hit.h,
        distance: hit.distance,
        dx: site.x - hit.x,
        ds: wrap(site.s - hit.s),
      };
      return;
    }
    this.drag = {
      x: event.clientX,
      y: event.clientY,
      turn: this.turn,
      tilt: this.tilt,
    };
  }
  move(event: PointerEvent) {
    if (!event.isPrimary) return;
    if (this.grab && this.flight) {
      const grab = this.grab;
      if (event.pointerId !== grab.pointer) return;
      const p = onShell(
        this.aim(event).ray,
        this.flat(),
        grab.h,
        grab.distance,
      );
      if (!p) return;
      grab.distance = p.distance;
      this.flight.moveDock(
        berth(p.x + grab.dx, p.s + this.shift + grab.ds, this.coast.ground),
      );
      this.showDock();
      return;
    }
    if (!this.drag) return;
    this.turn = this.drag.turn - (event.clientX - this.drag.x) * 0.005;
    this.tilt = this.drag.tilt + (event.clientY - this.drag.y) * 0.005;
  }
  up(event: PointerEvent) {
    if (!event.isPrimary) return;
    if (this.grab) {
      this.cancel();
      return;
    }
    const drag = this.drag;
    this.drag = undefined;
    if (drag && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) <= 4)
      this.selected.set(false);
    if (
      !drag ||
      Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 4 ||
      this.flat() !== 1
    )
      return;
    const camera = this.engine.camera;
    const rect = this.engine.renderer.domElement.getBoundingClientRect();
    const screen = new Vector3();
    let nearest = 36 ** 2;
    // Snap to a retained vertex even in the coarse reference. Compare projected relief,
    // not the intersection of the pointer with an imaginary zero-height plane.
    for (const { mesh, other } of this.coast.patches) {
      if (!mesh.visible && !other.visible) continue;
      const attr = mesh.geometry.getAttribute('position');
      for (let i = 0; i < attr.count; i += 2) {
        if (Math.round((attr.getZ(i) + halfWrap) / dz) % 2) continue;
        screen.fromBufferAttribute(attr, i);
        screen.z = wrap(screen.z - this.shift);
        screen.project(camera);
        if (screen.z < 0 || screen.z > 1) continue;
        const distance =
          (((screen.x + 1) * rect.width) / 2 + rect.left - event.clientX) ** 2 +
          (((1 - screen.y) * rect.height) / 2 + rect.top - event.clientY) ** 2;
        if (distance >= nearest) continue;
        nearest = distance;
        this.coast.anchor = site(
          Math.round((attr.getX(i) + halfLength) / dx),
          Math.round((attr.getZ(i) + halfWrap) / dz),
        );
      }
    }
    this.describePin();
  }
  cancel() {
    this.drag = undefined;
    this.grab = undefined;
  }

  readonly suites: readonly TestSuite<{
    flat: number;
    sweep: boolean;
    cpuInstances: boolean;
  }>[] = [1, 2].map((version) => ({
    id: 'cylinder-coast',
    version,
    title: 'Cylinder coast · ' + (version === 1 ? 'CPU' : 'GPU') + ' instances',
    purpose: 'performance',
    requiresVisualReview: true,
    scenarios: ['Closed', 'Half open', 'Map', 'Round trip'].map((label, i) => ({
      id: ['closed', 'half', 'map', 'sweep'][i],
      label,
      settings: {
        flat: [0, 0.5, 1, 0][i],
        sweep: i === 3,
        cpuInstances: version === 1,
      },
      warmupMs: 500,
      durationMs: i === 3 ? 5400 : 1800,
    })),
  }));
  readonly adapter: TestRunAdapter<
    { flat: number; sweep: boolean; cpuInstances: boolean },
    {
      mode: 'End' | 'Bay';
      flat: number;
      zoom: number;
      turn: number;
      tilt: number;
      reference: boolean;
      cpuInstances: boolean;
    }
  > = {
    capture: () => {
      const mode = this.mode();
      if (
        mode === 'Exterior' ||
        mode === 'Section' ||
        mode === 'Follow' ||
        mode === 'Crossing' ||
        mode === 'Grove' ||
        mode === 'Sky' ||
        mode === 'Dock' ||
        mode === 'Ride' ||
        this.shift !== 0 ||
        this.animation ||
        this.scale() !== 1
      )
        throw Error(
          'Use the 1× overview with a 0° seam and finish the camera move first.',
        );
      return {
        mode,
        flat: this.flat(),
        zoom: this.zoom,
        turn: this.turn,
        tilt: this.tilt,
        reference: this.reference(),
        cpuInstances: this.coast.cpuInstances,
      };
    },
    apply: ({ settings }) => {
      this.cancel();
      this.coast.cpuInstances = settings.cpuInstances;
      this.reference.set(false);
      this.view('End');
      this.scrub(settings.flat);
    },
    ready: async (context) => {
      const start = this.frames;
      while (this.frames < start + 3) await context.wait(16);
    },
    measure: async ({ settings, durationMs }, context) => {
      const sampler = this.engine.fpsController.frameSampler;
      if (sampler.isActive) throw Error('Frame sampler already in use');
      const intervals: number[] = [],
        updates: number[] = [];
      let low = Infinity,
        peak = 0,
        last = 0,
        returned = false;
      const start = performance.now(),
        steps = this.flight!.steps;
      sampler.start();
      const sub = this.engine.renderComplete$.subscribe(({ renderedAt }) => {
        if (last) intervals.push(renderedAt - last);
        last = renderedAt;
        updates.push(this.cpu);
        low = Math.min(low, this.coast.visible);
        peak = Math.max(peak, this.flat());
        if (peak === 1 && this.flat() === 0) returned = true;
        if (settings.sweep) {
          const t = clamp((performance.now() - start) / durationMs);
          this.scrub(ease(clamp(Math.min(t, 1 - t) * 2.3 - 0.05)));
        }
      });
      let summary;
      try {
        await context.wait(durationMs);
      } finally {
        sub.unsubscribe();
        summary = sampler.stop();
      }
      return {
        checks: [
          {
            name: 'Terrain present on every frame',
            passed: updates.length > 2 && low > 0,
          },
          { name: 'Ribcage progressed', passed: this.flight!.steps > steps },
          {
            name: 'Requested projection rendered',
            passed: settings.sweep ? returned : peak === settings.flat,
          },
        ],
        metrics: [
          {
            name: 'interval',
            unit: 'ms',
            source: 'Time between renders',
            samples: intervals,
          },
          {
            name: 'update',
            unit: 'ms',
            source: 'Habitat update including projection and physics',
            samples: updates,
          },
        ],
        details: {
          engineCpu95: summary.cpuP95Ms,
          gpu95: summary.gpuPasses?.total.p95Ms ?? null,
          timerPassed: summary.gpuPasses?.selfTest.passed ?? false,
          verdict: summary.verdict,
        },
        validityIssues: summary.invalidReasons,
        limitations: [
          'Session keeps running in the rotating frame. Use the full-window replay for comparable timing.',
        ],
      };
    },
    restore: (s) => {
      this.view(s.mode);
      this.scrub(s.flat);
      this.turn = s.turn;
      this.tilt = s.tilt;
      this.zoom = s.zoom;
      this.reference.set(s.reference);
      this.coast.cpuInstances = s.cpuInstances;
    },
    environment: () => this.environment(),
  };
  private describePin() {
    const { x, s } = this.coast.anchor;
    this.pin.set(
      [x, s].map((v) => ((v * this.scale()) / 1000).toFixed(2)).join(' / ') +
        ' km',
    );
  }
}
