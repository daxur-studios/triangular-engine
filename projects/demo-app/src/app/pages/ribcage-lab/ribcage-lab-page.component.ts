import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Color, PerspectiveCamera, Vector3 } from 'three';
import { STEP_SECONDS } from '@daxur-studios/ribcage';
import { EngineModule, EngineService } from 'triangular-engine';
import { DemoKit, installDemoKitPageApi, type IDemoKitState } from 'triangular-engine/demo-kit';
import { RibcageFlightScene, type RibcageFlightEvents, type RibcageFollow } from './core/ribcage-flight';

/** Metres of scene the side camera frames around the craft. */
const FRAMING_M = 40;
/** At most this many sim steps per rendered frame, so a slow frame never spirals. */
const MAX_STEPS_PER_FRAME = 4;
const CAMERA_FAR_M = 20000;

/** Where the followed craft sat in the last rendered frame, in canvas CSS pixels. */
export interface RibcageLabScreenBox {
  /** Projected rect of the framed bounds' eight corners. */
  readonly rect: { left: number; top: number; right: number; bottom: number };
  /** All eight corners are in front of the camera. */
  readonly inFront: boolean;
  /** The rect lies wholly inside the canvas. */
  readonly inside: boolean;
  /** The rect's height as a share of the canvas height. */
  readonly heightShare: number;
  /** The larger of the rect's width and height shares, so a stage lying on its side still counts its length. */
  readonly sizeShare: number;
  readonly canvas: { left: number; top: number; width: number; height: number };
}

export interface RibcageLabRead {
  readonly step: number;
  readonly timeS: number;
  readonly follow: RibcageFollow;
  readonly paused: boolean;
  readonly events: RibcageFlightEvents;
  readonly camera: IDemoKitState['camera'];
}

/** `window.ribcageLab`, for tests and video recipes: pause, step to an exact point, then read where the craft is on screen. */
export interface RibcageLabPageApi {
  ready(): boolean;
  read(): RibcageLabRead;
  pause(paused: boolean): RibcageLabRead;
  follow(follow: RibcageFollow): RibcageLabRead;
  /** Steps the sim to `step` (never backwards), then waits for the next rendered frame. */
  stepTo(step: number): Promise<RibcageLabRead>;
  /** Waits for the next rendered frame and reports the framed craft's screen box in it. */
  screenBox(): Promise<RibcageLabScreenBox>;
}

/**
 * ribcage's two-stage rocket flight (node-beam physics, wasm) drawn in the engine, with the DemoKit side camera
 * following the craft. `window.ribcageLab` lets a test step to liftoff, staging and coast and check the craft is framed.
 */
@Component({
  selector: 'app-ribcage-lab-page',
  imports: [RouterLink, EngineModule],
  templateUrl: './ribcage-lab-page.component.html',
  styleUrl: './ribcage-lab-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [EngineService.provide({ showFPS: true })],
  host: { class: 'flex-page' },
})
export class RibcageLabPageComponent {
  readonly status = signal('Loading ribcage wasm…');
  readonly error = signal<string | null>(null);
  readonly paused = signal(false);
  readonly followed = signal<RibcageFollow>('upper');

  readonly #engine = inject(EngineService);
  readonly #camera = new PerspectiveCamera(30, 16 / 9, 0.5, CAMERA_FAR_M);
  #flight: RibcageFlightScene | undefined;
  #kit: DemoKit | undefined;
  #removeKitApi: (() => void) | undefined;
  #accumulatorS = 0;
  #destroyed = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.#engine.scene.background = new Color('#0d1320');
    this.#engine.camera$.next(this.#camera);

    this.#engine.tick$.pipe(takeUntilDestroyed(destroyRef)).subscribe((delta) => this.#onTick(delta));
    this.#engine.beforeRender$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => this.#kit?.update());

    const api: RibcageLabPageApi = {
      ready: () => !!this.#flight,
      read: () => this.#read(),
      pause: (paused) => { this.paused.set(paused); return this.#read(); },
      follow: (follow) => { this.setFollow(follow); return this.#read(); },
      stepTo: async (step) => {
        this.#flight?.advanceTo(step);
        await this.#nextFrame();
        return this.#read();
      },
      screenBox: async () => {
        await this.#nextFrame();
        return this.#screenBox();
      },
    };
    (window as unknown as { ribcageLab?: RibcageLabPageApi }).ribcageLab = api;

    destroyRef.onDestroy(() => {
      this.#destroyed = true;
      delete (window as unknown as { ribcageLab?: RibcageLabPageApi }).ribcageLab;
      this.#teardown();
    });

    void this.#load();
  }

  togglePause(): void { this.paused.update((p) => !p); }

  setFollow(follow: RibcageFollow): void {
    this.followed.set(follow);
    this.#kit?.set({ clearTrail: true });
  }

  restart(): void {
    this.#teardown();
    void this.#load();
  }

  async #load(): Promise<void> {
    this.status.set('Loading ribcage wasm…');
    this.error.set(null);
    try {
      const flight = await RibcageFlightScene.load();
      if (this.#destroyed) { flight.dispose(); return; }
      this.#flight = flight;
      this.#engine.scene.add(flight.root);
      this.#kit = new DemoKit({
        scene: this.#engine.scene,
        camera: () => this.#engine.camera,
        canvas: () => this.#engine.canvas,
        subject: () => this.#flight?.subject(this.followed()),
        applyCameraView: (view) => {
          this.#camera.position.set(...view.positionM);
          this.#camera.lookAt(...view.targetM);
        },
      });
      this.#kit.set({ camera: 'side', framingM: FRAMING_M, trail: true, vectors: ['velocity', 'thrust'], telemetry: true, focusBox: false });
      this.#removeKitApi = installDemoKitPageApi(this.#kit);
      this.#accumulatorS = 0;
      this.status.set('Flying');
    } catch (cause) {
      this.error.set(cause instanceof Error ? cause.message : String(cause));
      this.status.set('Failed to load');
    }
  }

  #teardown(): void {
    this.#removeKitApi?.();
    this.#removeKitApi = undefined;
    this.#kit?.dispose();
    this.#kit = undefined;
    this.#flight?.dispose();
    this.#flight = undefined;
  }

  #onTick(deltaS: number): void {
    const flight = this.#flight;
    if (!flight || this.paused()) return;
    this.#accumulatorS += Math.min(deltaS, MAX_STEPS_PER_FRAME * STEP_SECONDS);
    const steps = Math.floor(this.#accumulatorS / STEP_SECONDS);
    if (steps > 0) {
      this.#accumulatorS -= steps * STEP_SECONDS;
      flight.advance(steps);
    }
  }

  #read(): RibcageLabRead {
    const flight = this.#flight;
    return {
      step: flight?.step ?? 0,
      timeS: flight?.timeS ?? 0,
      follow: this.followed(),
      paused: this.paused(),
      events: flight ? structuredClone(flight.events) : { staged: -1, flameout: [-1, -1] },
      camera: this.#kit?.state.camera ?? 'free',
    };
  }

  #nextFrame(): Promise<unknown> {
    return firstValueFrom(this.#engine.renderComplete$);
  }

  #screenBox(): RibcageLabScreenBox {
    const canvas = this.#engine.canvas;
    const bounds = canvas.getBoundingClientRect();
    const canvasBox = { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height };
    const empty = { rect: { left: 0, top: 0, right: 0, bottom: 0 }, inFront: false, inside: false, heightShare: 0, sizeShare: 0, canvas: canvasBox };
    const flight = this.#flight;
    if (!flight || !bounds.width || !bounds.height) return empty;
    const { min, max } = flight.framedBounds(this.followed());
    const camera = this.#engine.camera;
    camera.updateMatrixWorld();
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    let inFront = true;
    const view = new Vector3();
    for (let i = 0; i < 8; i++) {
      const corner = new Vector3(i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]);
      view.copy(corner).applyMatrix4(camera.matrixWorldInverse);
      if (view.z >= 0) inFront = false;
      corner.project(camera);
      const x = ((corner.x + 1) / 2) * bounds.width;
      const y = ((1 - corner.y) / 2) * bounds.height;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    const inside = inFront && left >= 0 && top >= 0 && right <= bounds.width && bottom <= bounds.height;
    return { rect: { left, top, right, bottom }, inFront, inside, heightShare: (bottom - top) / bounds.height,
      sizeShare: Math.max((right - left) / bounds.width, (bottom - top) / bounds.height), canvas: canvasBox };
  }
}
