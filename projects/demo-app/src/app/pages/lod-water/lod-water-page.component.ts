import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { PerspectiveCamera } from 'three';
import { EngineModule, EngineService, registerSteppedCaptureAdapter } from 'triangular-engine';
import {
  LodWaterComponent,
  SEA_STATES,
  WATER_LOOKS,
  type LodWater,
  type SeaState,
  type WaterLookId,
  type WaterShape,
} from 'triangular-engine/lod-water';
import { WaterScene } from './water-scene';

const SHAPES: Record<WaterShape['kind'], WaterShape> = {
  plane: { kind: 'plane' },
  sphere: { kind: 'sphere', radiusM: 6_371_000 },
  cylinder: { kind: 'cylinder', radiusM: 1200 },
};
/** Height above the still water in metres, then pitch in radians. */
const PLACES = {
  Deck: [3.2, -0.1],
  Under: [-3, 0.1],
  Drone: [45, -0.45],
  High: [700, -0.5],
  Orbit: [12_000_000, -1.5],
} as const;
type Place = keyof typeof PLACES;

/** Raft position in metres over the surface, in front of the starting view. */
const RAFT = [3, -13] as const;

/** One ocean on three worlds, from under the surface to orbit. */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-lod-water-page',
  imports: [EngineModule, LodWaterComponent],
  providers: [
    EngineService.provide({
      showFPS: true,
      gpuTiming: true,
      // The raft and the water must read the same clock in the same frame.
      syncChangeDetection: 'perFrame',
      preferredRenderer: 'webgpu',
      webGpuRendererParameters: { antialias: false, trackTimestamp: true, reversedDepthBuffer: true },
    }),
  ],
  host: { class: 'flex-page' },
  template: `
    <scene [showFps]="true">
      <lodWater
        [shape]="shape()"
        [body]="world.body"
        [look]="look()"
        [sea]="sea()"
        [time]="time()"
        [sunDirection]="world.sun"
      />
      <ng-template portalTarget="overlay" lane="bottomStart">
        <section>
          <strong>Open water</strong>
          <div role="group" aria-label="World">
            @for (kind of kinds; track kind) {
              <button (click)="choose(kind)" [attr.aria-pressed]="kind === shape().kind">{{ names[kind] }}</button>
            }
          </div>
          <div role="group" aria-label="Look">
            @for (id of looks; track id) {
              <button (click)="look.set(id)" [attr.aria-pressed]="id === look()">
                {{ id === 'realistic' ? 'Realistic' : 'Stylized' }}
              </button>
            }
          </div>
          <div role="group" aria-label="Sea">
            @for (state of states; track state) {
              <button (click)="target.set(state)" [attr.aria-pressed]="state === target()">
                {{ state === 'calm' ? 'Calm' : state === 'swell' ? 'Swell' : 'Storm' }}
              </button>
            }
            {{ sea().toFixed(1) }} m waves
          </div>
          <div role="group" aria-label="Camera">
            @for (name of places(); track name) {
              <button (click)="go(name)">{{ name }}</button>
            }
          </div>
          <div>
            <button (click)="sail.set(!sail())" [attr.aria-pressed]="sail()">Move</button>
            <button (click)="paused.set(!paused())" [attr.aria-pressed]="paused()">Pause waves</button>
          </div>
          <small>Drag to look, scroll to change height.</small>
        </section>
      </ng-template>
    </scene>
  `,
  styles: `
    section {
      pointer-events: auto;
      color: #eafaff;
      background: #061628d9;
      border-radius: 12px;
      padding: 14px;
      font: 14px system-ui;
      font-variant-numeric: tabular-nums;
    }
    strong {
      font-size: 17px;
    }
    div {
      margin-top: 8px;
    }
    small {
      display: block;
      margin-top: 8px;
      opacity: 0.75;
    }
    button {
      border: none;
      background: #28465d;
      color: white;
      padding: 6px 10px;
      border-radius: 6px;
      margin-right: 5px;
      cursor: pointer;
    }
    button[aria-pressed='true'] {
      background: #82e0d0;
      color: #082332;
    }
  `,
})
export class LodWaterPageComponent {
  private readonly engine = inject(EngineService);
  private readonly ocean = viewChild(LodWaterComponent);

  readonly kinds = ['plane', 'sphere', 'cylinder'] as const;
  readonly names = { plane: 'Flat', sphere: 'Planet', cylinder: 'Habitat' } as const;
  readonly looks = ['realistic', 'stylized'] as const satisfies readonly WaterLookId[];
  readonly states = ['calm', 'swell', 'storm'] as const satisfies readonly SeaState[];

  readonly shape = signal<WaterShape>(SHAPES.sphere);
  readonly look = signal<WaterLookId>('realistic');
  readonly target = signal<SeaState>('swell');
  readonly sea = signal<number>(SEA_STATES.swell);
  readonly time = signal(0);
  readonly sail = signal(false);
  readonly paused = signal(false);
  /** Only a planet has an outside to orbit. */
  readonly places = computed(() =>
    (Object.keys(PLACES) as Place[]).filter((name) => name !== 'Orbit' || this.shape().kind === 'sphere'),
  );

  readonly world = new WaterScene(this.engine.scene);
  private readonly camera = { u: 0, v: 0, h: 3.2, yaw: 0, pitch: -0.1 };
  private ride = 0;
  private aim?: { h: number; pitch: number };

  constructor() {
    const { engine, world, camera } = this;
    world.world(this.shape());
    // Before children: `<lodWater>` reads the camera and the body in `beforeRender$`.
    const tick = engine.tick$.subscribe((delta) => this.step(Math.min(delta, 0.1)));
    let held = false;
    const canvas = () => engine.renderer?.domElement as HTMLCanvasElement | undefined;
    const down = (event: PointerEvent) => (held = event.target === canvas());
    const up = () => (held = false);
    const move = (event: PointerEvent) => {
      if (!held) return;
      this.aim = undefined;
      camera.yaw += event.movementX * 0.003;
      camera.pitch = Math.max(-1.55, Math.min(1.55, camera.pitch + event.movementY * 0.003));
    };
    const wheel = (event: WheelEvent) => {
      if (event.target !== canvas()) return;
      this.aim = undefined;
      // Steps grow with height, and pass through the surface.
      const step = Math.sign(event.deltaY) * Math.max(0.4, Math.abs(camera.h) * 0.12);
      camera.h = this.within(camera.h + step);
    };
    const events: [string, (event: never) => void][] = [
      ['pointerdown', down], ['pointerup', up], ['pointercancel', up], ['pointermove', move], ['wheel', wheel],
    ];
    for (const [name, handler] of events) window.addEventListener(name, handler as EventListener, { passive: true });
    const changes = inject(ChangeDetectorRef);
    // Lets a recorder advance the page frame by frame: /lod-water?capture=1
    const release = new URLSearchParams(location.search).has('capture')
      ? registerSteppedCaptureAdapter(engine, { id: 'lod-water', afterStep: () => changes.detectChanges() })
      : undefined;
    inject(DestroyRef).onDestroy(() => {
      release?.();
      tick.unsubscribe();
      for (const [name, handler] of events) window.removeEventListener(name, handler as EventListener);
      world.dispose();
    });
  }

  choose(kind: WaterShape['kind']): void {
    this.shape.set(SHAPES[kind]);
    this.world.world(SHAPES[kind]);
    Object.assign(this.camera, { u: 0, v: 0, yaw: 0 });
    this.go('Deck', true);
  }

  go(place: Place, now = false): void {
    const [h, pitch] = PLACES[place];
    this.aim = { h, pitch };
    if (!now) return;
    Object.assign(this.camera, this.aim);
    this.aim = undefined;
  }

  private step(delta: number): void {
    const { camera, world } = this;
    if (!this.paused()) this.time.update((t) => t + delta);
    const height = SEA_STATES[this.target()];
    this.sea.update((now) => (Math.abs(height - now) < 0.005 ? height : now + (height - now) * (1 - Math.exp(-delta * 0.9))));
    if (this.sail()) camera.v -= delta * Math.max(6, Math.abs(camera.h) * 0.3);
    if (this.aim) {
      // Ease in a scale that treats 3 m to 30 m like 3 km to 30 km.
      const share = 1 - Math.exp(-delta * 1.7);
      camera.h = Math.sinh(Math.asinh(camera.h) + (Math.asinh(this.aim.h) - Math.asinh(camera.h)) * share);
      camera.pitch += (this.aim.pitch - camera.pitch) * share;
      if (Math.abs(Math.asinh(this.aim.h) - Math.asinh(camera.h)) < 0.002) this.aim = undefined;
    }

    world.paintSky(WATER_LOOKS[this.look()]);
    const water = this.ocean()?.water();
    if (water) {
      water.time = this.time();
      water.waveHeightM = this.sea();
      world.float(RAFT[0], RAFT[1], (point) => water.heightAt(point));
    }
    const view = this.engine.camera;
    if (!(view instanceof PerspectiveCamera)) return;
    // Close enough for the waterline, far enough to keep the island in view from orbit. Reversed depth holds both.
    if (view.near !== 0.05) {
      view.near = 0.05;
      view.far = 1e8;
      view.fov = 60;
      view.updateProjectionMatrix();
    }
    world.view(view, camera.u, camera.v, camera.h + this.lift(delta, water), camera.yaw, camera.pitch);
  }

  /** Near the surface the camera rides the larger waves, so a storm crest does not swallow it. */
  private lift(delta: number, water: LodWater | undefined): number {
    const { u, v, h } = this.camera;
    const at = this.world.frameAt(u, v, 0).elements;
    const wave = water && h > 0 ? water.heightAt([at[12], at[13], at[14]]) * Math.exp(-h / 25) : 0;
    this.ride += (wave - this.ride) * (1 - Math.exp(-delta * 4));
    return this.ride;
  }

  private within(h: number): number {
    const shape = this.shape();
    return Math.max(-40, Math.min(shape.kind === 'cylinder' ? shape.radiusM * 0.95 : 3e7, h));
  }
}
