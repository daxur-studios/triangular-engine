import {
  ApplicationRef,
  Injectable,
  isDevMode,
  Provider,
  WritableSignal,
  inject,
  signal,
} from '@angular/core';
import {
  BehaviorSubject,
  ReplaySubject,
  Subject,
  Subscription,
  filter,
  firstValueFrom,
} from 'rxjs';
import {
  ACESFilmicToneMapping,
  BufferGeometry,
  Camera,
  Mesh,
  OrthographicCamera,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  Timer,
  Vector2,
  WebGLRenderer,
  WebGLRendererParameters,
} from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import type { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { WebGPURenderer } from 'three/webgpu';

import {
  Cursor,
  ENGINE_OPTIONS,
  EngineFramePhase,
  EngineRenderPipeline,
  FPSController,
  GpuPassRecorder,
  IEngine,
  IEngineOptions,
  provideEngineOptions,
} from '../models';

import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { CSS3DRenderer } from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import type { SceneComponent } from '../components/object-3d/scene/scene.component';

import { toSignal } from '@angular/core/rxjs-interop';
import {
  acceleratedRaycast,
  computeBoundsTree,
  disposeBoundsTree,
} from 'three-mesh-bvh';
import { EngineSettingsService } from './engine-settings.service';
import { EngineInputService } from './engine-input.service';
import { withRendererDefaults } from './renderer-defaults';

/** How long one GPU timestamp readback may stay pending before its slot is released. */
const GPU_READBACK_TIMEOUT_MS = 500;

class GpuReadbackTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`GPU timestamp readback timed out after ${timeoutMs} ms`);
    this.name = 'GpuReadbackTimeoutError';
  }
}

/** Application-level provider. Scene components can override options with `EngineService.provide(...)`. */
export function provideTriangularEngine(
  options: IEngineOptions = {},
): Provider[] {
  return [EngineService, EngineInputService, provideEngineOptions(options)];
}

@Injectable()
export class EngineService implements IEngine {
  static provideEngineOptions = provideEngineOptions;
  static provide(options: IEngineOptions = {}): Provider[] {
    return [EngineService, EngineInputService, provideEngineOptions(options)];
  }

  static instance = 0;
  static activeInstance: EngineService | undefined;
  public readonly instance: number;

  //#region Injected Dependencies
  readonly options = inject<IEngineOptions>(ENGINE_OPTIONS);
  readonly engineSettingsService = inject(EngineSettingsService);
  readonly input = inject(EngineInputService);

  //#endregion

  //#region Core

  //#region Sizes
  public resolution$ = new BehaviorSubject<{ width: number; height: number }>({
    width: 50,
    height: 50,
  });

  public width$ = new BehaviorSubject<number>(1);
  public height$ = new BehaviorSubject<number>(1);
  public get width() {
    return this.width$.value;
  }
  public get height() {
    return this.height$.value;
  }

  //#endregion

  readonly canvas = document.createElement('canvas');
  readonly scene = new Scene();

  webGLRenderer?: WebGLRenderer;

  renderer: WebGLRenderer | WebGPURenderer;
  CSS2DRenderer: CSS2DRenderer | undefined;
  CSS3DRenderer: CSS3DRenderer | undefined;

  public composer: EffectComposer | undefined;
  /** Set by EffectComposerComponent when using declarative post-processing (WebGL only). */
  public renderPass: RenderPass | undefined;
  public renderPipeline: EngineRenderPipeline | undefined;
  private composerPipeline: EngineRenderPipeline | undefined;

  public readonly timer = new Timer();
  /** @deprecated Use `timer` instead. */
  public get clock(): Timer {
    return this.timer;
  }

  readonly camera$: BehaviorSubject<Camera> = new BehaviorSubject<Camera>(
    new PerspectiveCamera(),
  );
  /** Created from the camera$ BehaviorSubject */
  readonly cameraSignal = toSignal(this.camera$);
  get camera() {
    return this.camera$.value;
  }

  //#endregion

  //#region Lifecycle Events

  public readonly speedFactor$ =
    this.options.speedFactor$ || new BehaviorSubject(1);

  readonly elapsedTime$: BehaviorSubject<number> =
    this.options.elapsedTime$ || new BehaviorSubject(0);

  /**
   * value: delta time * speed factor
   *
   * Ticker for the rendering loop, holds the delta time * speed factor.
   * Unit: seconds
   */
  readonly tick$: BehaviorSubject<number> = new BehaviorSubject<number>(0);
  /**
   * Fired after all tick$ subscribers run, before the change-detection sync
   * and `lateUpdate$`. Late simulation work goes here; a signal written here
   * still reaches the scene this frame when `syncChangeDetection` is
   * `'perFrame'`.
   */
  readonly postTick$ = new Subject<void>();
  /**
   * Fired after `postTick$` and the change-detection sync, before
   * `beforeRender$`. Anything that follows another object (an
   * `orbitControls` follow, a light's `shadowFollow`) reads it here, once
   * the frame's simulation writes and, with `syncChangeDetection:
   * 'perFrame'`, its template bindings and effects have landed. Don't
   * write scene state here that something else in `lateUpdate$` reads:
   * order between its subscribers is subscription order.
   */
  readonly lateUpdate$ = new Subject<void>();
  /** How long the last per-frame change-detection sync took, in ms (0 while it is off). */
  lastSyncMs = 0;
  /**
   * The part of the frame the engine is in. `'lateCheck'` is the dev-mode
   * pass after the render (`IEngineOptions.warnLateSceneWrites`); `'idle'`
   * is between frames (input events, async work, Angular's own scheduling).
   */
  framePhase: EngineFramePhase = 'idle';
  readonly #lateSceneWritesWarned = new Set<string>();
  /** True between `beginStepping()` and `endStepping()`: the caller owns the clock and every `stepFrame` renders. */
  #stepping = false;
  /** The caller-owned clock `stepFrame` advances, in milliseconds. */
  #stepClockMs = 0;
  /** Set once the render clock is seen going backwards, so the warning is not repeated every frame. */
  #warnedBackwardClock = false;
  /** Owner id of the one readback in flight, or `null` when none is pending (see `#collectGpuTiming`). */
  #gpuTimingOwner: number | null = null;
  #gpuTimingGeneration = 0;
  readonly #drawingBufferSize = new Vector2();
  #lastGpuTimingMs: number | undefined;
  /** Names each timestamped render pass when it begins, so a readback can be split per pass. */
  readonly #gpuPasses = new GpuPassRecorder();
  /** Inspectors whose `beginRender` already feeds `#gpuPasses` (the renderer's inspector can be replaced). */
  readonly #gpuPassInspectors = new WeakSet<object>();
  readonly #appRef = inject(ApplicationRef);
  /**
   * Fired after `lateUpdate$` camera/controllers have settled, immediately before
   * rendering. Camera-relative render systems should update here.
   */
  readonly beforeRender$ = new Subject<void>();
  /** Emits after the renderer and optional overlay renderers complete successfully. */
  readonly renderComplete$ = new Subject<{ frameId: number; renderedAt: number }>();
  private renderFrameId = 0;

  /** Triggered when the SceneComponent is destroyed */
  readonly onDestroy$ = new ReplaySubject<void>();

  /** Single live `resolution$` subscription for the WebGPU renderer. */
  private webGpuResolutionSub?: Subscription;
  /** Init started for a WebGPU renderer; resolves true on success, false after reporting a failure. */
  private webGpuInit?: { renderer: WebGPURenderer; ready: Promise<boolean> };

  readonly onBeginPlay$ = new ReplaySubject<void>();
  readonly onEndPlay$ = new ReplaySubject<void>();
  readonly onBeginPlaySignal: WritableSignal<boolean> = signal(false);
  readonly onEndPlaySignal: WritableSignal<boolean> = signal(false);

  readonly isPlaying = signal(false);

  /** Emits unhandled exceptions captured during main loop execution phases */
  readonly error$ = new Subject<{ phase: string; error: unknown }>();
  /** Set to true when WebGL context loss occurs on canvas */
  readonly isContextLost = signal(false);
  //#endregion

  //#region Input Events
  readonly keyup$ = new BehaviorSubject<KeyboardEvent | null>(null);
  readonly keydown$ = new BehaviorSubject<KeyboardEvent | null>(null);
  readonly mouseup$ = new BehaviorSubject<MouseEvent | null>(null);
  readonly mousedown$ = new BehaviorSubject<MouseEvent | null>(null);
  readonly mousemove$ = new BehaviorSubject<MouseEvent | null>(null);
  readonly click$ = new BehaviorSubject<MouseEvent | null>(null);
  readonly dblclick$ = new BehaviorSubject<MouseEvent | null>(null);
  readonly wheel$ = new BehaviorSubject<WheelEvent | null>(null);
  readonly pointerdown$ = new BehaviorSubject<PointerEvent | null>(null);

  readonly mousewheel$ = new BehaviorSubject<
    Event | WheelEvent | MouseEvent | null
  >(null);
  readonly contextmenu$ = new BehaviorSubject<MouseEvent | null>(null);
  //#endregion
  public readonly isDraggingTransformControls$ = new BehaviorSubject<boolean>(
    false,
  );

  readonly cursor: Cursor;

  readonly fpsController: FPSController = new FPSController(this);

  private readonly onContextLost = (event: Event) => {
    event.preventDefault();
    this.isContextLost.set(true);
    this.stopLoop();
    console.warn('⚠️ [TriangularEngine] WebGL context lost. Pausing engine loop.');
  };

  private readonly onContextRestored = () => {
    console.log('✅ [TriangularEngine] WebGL context restored. Resuming engine loop.');
    this.isContextLost.set(false);
    this.startLoop();
  };

  constructor() {
    EngineService.instance++;
    this.instance = EngineService.instance;
    EngineService.activeInstance = this;
    this.scene.name = `EngineScene ${this.instance}`;
    this.camera$.value.name = `EngineDefaultCamera ${this.instance}`;
    console.debug('EngineService created, instance: ', this.instance);

    this.cursor = new Cursor(this);

    const renderer = this.initRenderer(this.options);
    this.renderer = renderer;

    BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
    BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
    Mesh.prototype.raycast = acceleratedRaycast;

    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  readonly sceneComponent = new BehaviorSubject<SceneComponent | undefined>(
    undefined,
  );

  public getSceneComponent() {
    return this.sceneComponent.value;
  }
  public async getSceneComponentAsync() {
    return await firstValueFrom(this.sceneComponent.pipe(filter((x) => !!x)));
  }
  public setSceneComponent(sceneComponent: SceneComponent) {
    this.sceneComponent.next(sceneComponent);
  }

  public consoleLogGroup(
    message: any,
    type?: 'log' | 'warn' | 'error' | 'debug',
  ) {
    if (type === 'warn') {
      console.warn(message);
    } else if (type === 'error') {
      console.error(message);
    } else if (type === 'debug') {
      console.debug(message);
    } else {
      console.log(message);
    }
  }

  onComponentDestroy(): void {
    this.stopLoop();

    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.error$.complete();

    this.onDestroy$.next();
    this.onDestroy$.complete();

    this.webGpuResolutionSub?.unsubscribe();
    this.webGpuResolutionSub = undefined;

    this.renderer?.dispose();
    if (EngineService.activeInstance === this)
      EngineService.activeInstance = undefined;
  }

  onComponentInit(): void {
    // WebGPU needs explicit initialization before the first render.
    if (this.renderer instanceof WebGPURenderer) {
      // Do not await to keep the signature synchronous; start loop after init completes.
      this.ensureWebGpuInit(this.renderer).then((ok) => {
        if (ok) this.startLoop();
      });
      return;
    }
    this.startLoop();
  }

  /**
   * Starts `init()` once per renderer. three's `init()` returns the same promise when called
   * again, so reuse is safe; failures are reported on `error$` and resolve to `false`.
   */
  private ensureWebGpuInit(renderer: WebGPURenderer): Promise<boolean> {
    if (this.webGpuInit?.renderer === renderer) return this.webGpuInit.ready;
    const ready = new Promise<unknown>((resolve) => resolve(renderer.init()))
      .then(
        () => true,
        (error) => {
          this.error$.next({ phase: 'renderer-init', error });
          console.error('[TriangularEngine] WebGPU renderer initialization failed.', error);
          return false;
        },
      );
    this.webGpuInit = { renderer, ready };
    return ready;
  }

  beginPlay() {
    this.onBeginPlay$.next();
    this.onBeginPlay$.complete();
    this.isPlaying.set(true);
  }
  endPlay() {
    this.onEndPlay$.next();
    this.onEndPlay$.complete();
    this.isPlaying.set(false);
  }

  private initRenderer(options?: IEngineOptions) {
    const preferred = options?.preferredRenderer ?? 'webgl';

    // Let WebGPURenderer select its own backend, including its WebGL2 fallback.
    if (preferred === 'webgpu') {
      const webGpuParams: any = {
        ...(options?.webGpuRendererParameters || {}),
      } as any;
      if (options?.transparent) {
        // Align behavior with WebGL when transparent scenes are requested
        (webGpuParams as any).alpha = true;
      }
      this.renderer = this.createWebGpuRenderer(webGpuParams);
      return this.renderer;
    }

    // Fallback to WebGL
    const webGLParams = options?.webGLRendererParameters || {};
    if (options?.transparent) {
      webGLParams.alpha = true;
    }
    this.renderer = this.createWebGlRenderer(webGLParams);
    return this.renderer;
  }
  /** Initiated in the canvas component */
  public initCss2dRenderer(element: HTMLElement) {
    this.CSS2DRenderer = new CSS2DRenderer({ element: element });
    this.CSS2DRenderer.setSize(this.width, this.height);
    this.CSS2DRenderer.domElement.style.position = 'absolute';
    this.CSS2DRenderer.domElement.style.pointerEvents = 'none';
    this.CSS2DRenderer.domElement.style.top = '0';
    this.CSS2DRenderer.domElement.style.width = '100%';
    this.CSS2DRenderer.domElement.style.height = '100%';

    //  document.body.appendChild(this.CSS2DRenderer.domElement);
  }
  /** Initiated in the canvas component */
  public initCss3dRenderer(element: HTMLElement) {
    this.CSS3DRenderer = new CSS3DRenderer({ element: element });
    this.CSS3DRenderer.setSize(this.width, this.height);
    this.CSS3DRenderer.domElement.style.position = 'absolute';
    this.CSS3DRenderer.domElement.style.pointerEvents = 'none';
    this.CSS3DRenderer.domElement.style.top = '0';
    this.CSS3DRenderer.domElement.style.width = '100%';
    this.CSS3DRenderer.domElement.style.height = '100%';

    //  document.body.appendChild(this.CSS3DRenderer.domElement);
  }
  public createWebGlRenderer(
    webGLRendererParameters?: WebGLRendererParameters,
  ): WebGLRenderer {
    if (this.renderer) {
      this.renderer.dispose();
    }

    this.renderer = new WebGLRenderer(
      withRendererDefaults({ canvas: this.canvas, ...webGLRendererParameters }),
    );

    this.renderer.info.autoReset = false;

    this.renderer.toneMapping =
      this.options.toneMapping ?? ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.options.toneMappingExposure ?? 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.renderer.setSize(this.width, this.height);

    this.renderer.setPixelRatio(this.pixelRatio);

    this.resolution$.subscribe(({ width, height }) =>
      this.onResize(width, height),
    );

    if (this.composer) {
      this.composer.renderer = this.renderer;
    }

    return this.renderer;
  }

  public createWebGpuRenderer(
    webGpuRendererParameters?: unknown,
  ): WebGPURenderer {
    if (this.renderer) {
      this.renderer.dispose();
    }

    const renderer = new WebGPURenderer(
      withRendererDefaults({
        canvas: this.canvas,
        trackTimestamp: this.options.gpuTiming === true,
        ...(webGpuRendererParameters || {}),
      }) as any,
    );

    renderer.info.autoReset = false;

    // Keep tone mapping alignment with WebGL defaults
    renderer.toneMapping = this.options.toneMapping ?? ACESFilmicToneMapping;
    renderer.toneMappingExposure = this.options.toneMappingExposure ?? 1.0;

    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;

    renderer.setSize(this.width, this.height);
    renderer.setPixelRatio(this.pixelRatio);

    this.webGpuResolutionSub?.unsubscribe();
    this.webGpuResolutionSub = this.resolution$.subscribe(({ width, height }) =>
      this.onResize(width, height),
    );

    this.renderer = renderer;
    // Recreated renderers (e.g. logarithmic depth buffer toggle) must be initialized too,
    // otherwise the render loop skips every frame.
    void this.ensureWebGpuInit(renderer);

    // Composer currently targets WebGL. Skip for WebGPU.
    return renderer;
  }

  private onResize(width: number, height: number) {
    if (!this.renderer) {
      return;
    }

    this.renderer.setSize(width, height, true);
    const pixelRatio = this.pixelRatio;
    this.renderPipeline?.setSize(width, height, pixelRatio);

    if (this.camera instanceof PerspectiveCamera) {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    } else if (this.camera instanceof OrthographicCamera) {
      const aspect = width / height;
      const viewHeight = this.camera.top - this.camera.bottom;
      this.camera.left = -((aspect * viewHeight) / 2);
      this.camera.right = (aspect * viewHeight) / 2;
      this.camera.updateProjectionMatrix();
    }

    this.renderer.setPixelRatio(pixelRatio);

    this.CSS2DRenderer?.setSize(this.width, this.height);
    this.CSS3DRenderer?.setSize(this.width, this.height);

    this.render(this.fpsController.lastRenderTime);
  }

  /**
   * Register the active effect composer (called by EffectComposerComponent).
   * When set, render() uses composer.render() instead of renderer.render().
   */
  public setComposer(composer: EffectComposer, renderPass?: RenderPass): void {
    const pipeline: EngineRenderPipeline = {
      render: (deltaTime) => composer.render(deltaTime),
      setSize: (width, height, pixelRatio) => {
        composer.setPixelRatio(pixelRatio);
        composer.setSize(width, height);
      },
    };

    this.registerRenderPipeline(pipeline);
    this.composer = composer;
    this.renderPass = renderPass;
    this.composerPipeline = pipeline;
  }

  /**
   * Clear the active effect composer (called by EffectComposerComponent on destroy).
   */
  public clearComposer(): void {
    if (this.composerPipeline) {
      this.unregisterRenderPipeline(this.composerPipeline);
      this.composerPipeline = undefined;
    }
    this.composer?.dispose();
    this.composer = undefined;
    this.renderPass = undefined;
  }

  /** Register the sole owner of the engine's main render. */
  public registerRenderPipeline(pipeline: EngineRenderPipeline): void {
    if (this.renderPipeline && this.renderPipeline !== pipeline) {
      throw new Error('An EngineRenderPipeline is already registered.');
    }

    this.renderPipeline = pipeline;
    pipeline.setSize(this.width, this.height, this.pixelRatio);
  }

  /** The configured renderer pixel ratio, or the engine's capped device default. */
  public get pixelRatio(): number {
    const pixelRatio = this.options.pixelRatio;
    return pixelRatio !== undefined && pixelRatio > 0
      ? pixelRatio
      : Math.min(window.devicePixelRatio, 2);
  }

  /** Remove a pipeline only when it is the currently registered instance. */
  public unregisterRenderPipeline(pipeline: EngineRenderPipeline): void {
    if (this.renderPipeline === pipeline) {
      this.renderPipeline = undefined;
    }
  }

  /** Start the rendering loop */
  async startLoop() {
    // await this.physicsService.worldPromise;
    const sceneComponent = await this.getSceneComponentAsync();

    // Check if we should only render on trigger
    if (sceneComponent.renderOnlyWhenThisIsTriggered() !== undefined) {
      // Initial render
      this.timer.update();
      this.render(this.timer.getElapsed(), true);
      return;
    }

    this.startAnimationLoop();
  }

  #loopRunning = false;

  public startAnimationLoop() {
    if (this.#stepping) this.endStepping();
    this.#loopRunning = true;
    this.renderer!.setAnimationLoop((time) => this.tick(time));
  }

  /** Handle single render requests */
  public requestSingleRender() {
    this.timer.update();
    this.render(this.timer.getElapsed(), true);
  }

  /** Stop the rendering loop */
  stopLoop() {
    this.#loopRunning = false;
    this.renderer?.setAnimationLoop(null);
  }

  /** Whether the engine's live animation loop is currently active. */
  public get isLoopRunning(): boolean {
    return this.#loopRunning;
  }

  //#region Offline stepping

  /**
   * Take over frame timing from the animation loop so frames can be rendered on
   * demand at a fixed spacing, whatever the wall clock does.
   *
   * Beginning a stepping session stops the animation loop, starts a fresh
   * caller-owned clock at `startMs`, and makes every `stepFrame()` render
   * exactly one frame — the fps limit and the monotonic render gate are
   * bypassed, because the caller is the pacing authority.
   *
   * Call `endStepping()` (or `startAnimationLoop()`) when done. Typical use is
   * an offline video export: step 1/60 s, encode the canvas, yield, repeat.
   *
   * @param startMs Initial value of the caller-owned clock, in milliseconds.
   */
  public beginStepping(startMs = 0): void {
    this.stopLoop();
    this.#warnedBackwardClock = false;
    this.#stepClockMs = startMs;
    this.#stepping = true;
    // The next frame starts a new clock domain, so a small virtual time is not
    // "backwards" relative to the animation loop's page-lifetime timestamps.
    this.fpsController.lastRenderTime = -1;
    // Re-base the frame timer on the caller's clock. Without this, the first
    // stepped frame measures the gap since the animation loop's last frame, and
    // a caller clock starting near zero produces a huge negative delta that
    // rewinds physics and `elapsedTime$`.
    this.timer.update(startMs);
  }

  /**
   * Advance the caller-owned clock by `deltaMs` and render exactly one frame.
   * Emits the full frame pipeline in the usual order (`tick$`, change
   * detection, `lateUpdate$`, `beforeRender$`, render).
   *
   * Starts a stepping session if none is active, so a forgotten
   * `beginStepping()` does not silently render nothing.
   *
   * @param deltaMs Simulation time this frame advances by, in milliseconds
   *   (for example `1000 / 60`).
   * @returns The new caller-owned clock value, in milliseconds.
   */
  public stepFrame(deltaMs: number): number {
    if (!this.#stepping) this.beginStepping(this.#stepClockMs);
    this.#stepClockMs += deltaMs;
    if (this.renderer instanceof WebGPURenderer && this.renderer.initialized) {
      this.#stepNodeFrame(this.renderer, deltaMs);
    }
    this.tick(this.#stepClockMs);
    return this.#stepClockMs;
  }

  // Three r187 has no public manual frame driver. PassNode caches the scene by
  // node frame ID, so render() alone can repeatedly present the same texture.
  #stepNodeFrame(renderer: WebGPURenderer, deltaMs: number): void {
    const three = renderer as unknown as {
      _animation: { start(): void };
      _nodes: { nodeFrame: { frameId: number; time: number; deltaTime: number; lastTime?: number } };
      info: { frame: number };
    };
    const frame = three._nodes?.nodeFrame;
    if (!frame || typeof frame.frameId !== 'number' || !three._animation?.start) {
      throw new Error('Unsupported Three.js frame clock for stepped rendering');
    }
    // The first render starts Three's internal loop synchronously, even with
    // no user callback. Prime it before setting time and count that first tick.
    const previous = frame.frameId;
    three._animation.start();
    if (frame.frameId === previous) frame.frameId++;
    three.info.frame = frame.frameId;
    // A browser refresh can also run between steps. Never accumulate its time
    // or carry a virtual timestamp into the first live NodeFrame.update().
    frame.time = this.#stepClockMs / 1000;
    frame.deltaTime = deltaMs / 1000;
    frame.lastTime = undefined;
  }

  /**
   * Leave stepping mode without restarting the animation loop, so the caller
   * can decide when (or whether) live rendering resumes. The caller-owned
   * clock keeps its value, so a later `stepFrame()` continues from it.
   */
  public endStepping(): void {
    this.#stepping = false;
    this.fpsController.lastRenderTime = -1;
    this.timer.update();
  }

  /** Whether a caller-driven stepping session is active. */
  public get isStepping(): boolean {
    return this.#stepping;
  }

  //#endregion

  /** Safely emits a value to a subject, catching unhandled subscriber errors without halting the loop */
  private safeEmit<T>(phase: string, subject: Subject<T>, value: T) {
    try {
      subject.next(value);
    } catch (err) {
      console.error(`🔥 [TriangularEngine] Uncaught error during phase '${phase}':`, err);
      this.error$.next({ phase, error: err });
    }
  }

  /** Ticker function runs every frame */
  tick(time: number) {
    if (this.isContextLost()) return;

    try {
      const startTime = performance.now();
      this.timer.update(time);

      // Delta Clamping: cap delta to prevent spiral of death / physics explosions (default: 0.1s max),
      // and never step time backwards — a clock that jumped back is not a simulation step.
      const rawDelta = Math.max(0, this.timer.getDelta());
      const maxDelta = this.options.maxDeltaTime ?? 0.1;
      const delta = Math.min(rawDelta, maxDelta) * this.speedFactor$.value;

      // Phase 1: Main Update Tick
      this.framePhase = 'tick';
      this.safeEmit('tick$', this.tick$, delta);

      try {
        this.elapsedTime$.next(this.elapsedTime$.value + delta);
      } catch (err) {
        console.error("🔥 [TriangularEngine] Uncaught error updating elapsedTime$:", err);
        this.error$.next({ phase: 'elapsedTime$', error: err });
      }

      // Phase 2: Post-Tick & Before-Render
      this.framePhase = 'postTick';
      this.safeEmit('postTick$', this.postTick$, undefined);
      this.framePhase = 'sync';
      this.#syncChangeDetection();
      this.framePhase = 'lateUpdate';
      this.safeEmit('lateUpdate$', this.lateUpdate$, undefined);
      this.framePhase = 'beforeRender';
      this.safeEmit('beforeRender$', this.beforeRender$, undefined);

      // Phase 3: Render Pass
      this.framePhase = 'render';
      try {
        this.render(time, false, delta);
      } catch (err) {
        console.error("🔥 [TriangularEngine] Uncaught error during render pass:", err);
        this.error$.next({ phase: 'render', error: err });
      }

      this.#checkLateSceneWrites();
      this.framePhase = 'idle';

      const frameTimeMs = performance.now() - startTime;
      this.fpsController.recordFrame(frameTimeMs);
    } catch (err) {
      console.error('🔥 [TriangularEngine] Uncaught top-level error in tick loop:', err);
      this.error$.next({ phase: 'tick_uncaught', error: err });
    }
  }

  /**
   * With `syncChangeDetection: 'perFrame'`, runs Angular change detection
   * between `postTick$` and `lateUpdate$`, so template bindings and effects
   * driven by signals written in `tick$`/`postTick$` apply to the scene in
   * the frame being drawn instead of after it.
   */
  #syncChangeDetection(): void {
    if (this.options.syncChangeDetection !== 'perFrame') {
      this.lastSyncMs = 0;
      return;
    }
    const start = performance.now();
    try {
      this.#appRef.tick();
    } catch (err) {
      console.error('🔥 [TriangularEngine] Uncaught error during change-detection sync:', err);
      this.error$.next({ phase: 'sync', error: err });
    }
    this.lastSyncMs = performance.now() - start;
  }

  /**
   * Dev-mode check (`IEngineOptions.warnLateSceneWrites`): one more
   * change-detection pass right after the render. Anything it applies to an
   * Object3D's transform was written after this frame's sync (in
   * `lateUpdate$`, `beforeRender$` or `renderComplete$`), so it was drawn a
   * frame late; `Object3DComponent` reports it through
   * `reportLateSceneWrite`. Angular would apply it before the next frame
   * anyway, so the check doesn't change what is drawn.
   */
  #checkLateSceneWrites(): void {
    if (this.options.syncChangeDetection !== 'perFrame') return;
    if (!(this.options.warnLateSceneWrites ?? isDevMode())) return;
    this.framePhase = 'lateCheck';
    try {
      this.#appRef.tick();
    } catch (err) {
      console.error('🔥 [TriangularEngine] Uncaught error during late scene-write check:', err);
      this.error$.next({ phase: 'lateCheck', error: err });
    }
  }

  /**
   * Called by `Object3DComponent` when one of its transform inputs is
   * applied in the dev-mode late check. Warns once per object (a
   * `quaternion` write also moves `rotation`; one warning is enough).
   */
  reportLateSceneWrite(objectName: string, input: string, element?: Element): void {
    if (this.#lateSceneWritesWarned.has(objectName)) return;
    this.#lateSceneWritesWarned.add(objectName);
    const where = element ? ` in ${elementPath(element)}` : '';
    console.warn(
      `[TriangularEngine] "${objectName}"${where}: ${input} was written after this frame's change-detection sync ` +
        '(in lateUpdate$, beforeRender$ or renderComplete$), so it was drawn a frame late. ' +
        'Write scene state in tick$ or postTick$, or set the Object3D directly where it is computed. ' +
        'See the triangular-engine skill, "Frame order". The element:',
      element,
    );
  }

  public render(time: number, force?: boolean, deltaTime = 0) {
    if (!this.renderer || !this.camera) return;
    // Resize and camera effects can request a frame before async WebGPU init completes.
    // onComponentInit starts the normal render loop once the backend is ready.
    if (this.renderer instanceof WebGPURenderer && !this.renderer.initialized) return;
    // A hidden or collapsed container gives a 0x0 drawing buffer; WebGPU raises validation errors
    // for the empty swapchain texture. The next resize with a real size resumes rendering.
    if (this.#hasEmptyDrawingBuffer()) return;

    // Only render if enough time has passed since the last frame
    if (!force && time < this.fpsController.lastRenderTime) {
      // A caller-supplied clock that restarts lower than the last render is the
      // classic silent trap: the fps gate then skips every frame. Warn once and
      // name the fix instead of dropping frames without a trace.
      if (isDevMode() && !this.#warnedBackwardClock) {
        this.#warnedBackwardClock = true;
        console.warn(
          `[TriangularEngine] Render clock went backwards (${time.toFixed(1)} ms after ` +
            `${this.fpsController.lastRenderTime.toFixed(1)} ms), so this frame is skipped and ` +
            'later frames in the same clock domain may be dropped too. Keep a supplied time ' +
            'monotonic, or use beginStepping()/stepFrame() for caller-driven frame timing.',
        );
      }
    }
    if (
      force ||
      this.#stepping ||
      time - this.fpsController.lastRenderTime >=
        this.fpsController.fpsLimitInterval
    ) {
      this.renderer.info.reset();
      if (this.options.gpuTiming === true) this.#watchGpuPasses();

      if (this.renderPipeline) {
        this.renderPipeline.render(deltaTime);
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      if (this.CSS2DRenderer)
        this.CSS2DRenderer.render(this.scene, this.camera);

      if (this.CSS3DRenderer)
        this.CSS3DRenderer.render(this.scene, this.camera);

      this.fpsController.lastRenderTime = time;
      this.#collectGpuTiming();
      this.safeEmit('renderComplete$', this.renderComplete$, {
        frameId: ++this.renderFrameId,
        renderedAt: performance.now(),
      });
    }
  }
  #hasEmptyDrawingBuffer(): boolean {
    const renderer = this.renderer;
    if (typeof renderer?.getDrawingBufferSize !== 'function') return false;
    renderer.getDrawingBufferSize(this.#drawingBufferSize);
    return this.#drawingBufferSize.x === 0 || this.#drawingBufferSize.y === 0;
  }

  /**
   * Reads the last render's GPU timestamp (`gpuTiming`) without stalling the frame: at most one
   * readback is in flight, and frames that finish while it is pending are not sampled.
   */
  #collectGpuTiming(): void {
    const renderer = this.renderer as WebGPURenderer | undefined;
    if (this.options.gpuTiming !== true || this.#gpuTimingOwner !== null) return;
    if (typeof renderer?.resolveTimestampsAsync !== 'function') return;
    const owner = ++this.#gpuTimingGeneration;
    this.#gpuTimingOwner = owner;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A readback that never settles must not block collection for good: the timeout releases the
    // slot, and the late result of that readback is dropped because its owner no longer matches.
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new GpuReadbackTimeoutError(GPU_READBACK_TIMEOUT_MS)),
        GPU_READBACK_TIMEOUT_MS,
      );
    });
    Promise.race([renderer.resolveTimestampsAsync('render'), timeout])
      .then((ms) => {
        if (this.#gpuTimingOwner !== owner) return;
        if (typeof ms === 'number') this.#recordGpuPasses(renderer, ms);
        // Installed Three.js returns its previous duration when a readback fails internally, so an
        // identical value is treated as stale rather than as a new sample.
        if (typeof ms !== 'number' || ms === this.#lastGpuTimingMs) return;
        this.#lastGpuTimingMs = ms;
        this.fpsController.recordGpuFrameTime(ms);
      })
      .catch((err) => {
        if (this.#gpuTimingOwner !== owner) return;
        if (err instanceof GpuReadbackTimeoutError) this.#gpuTimingOwner = null;
        this.error$.next({ phase: 'gpuTiming', error: err });
      })
      .finally(() => {
        clearTimeout(timer);
        if (this.#gpuTimingOwner === owner) this.#gpuTimingOwner = null;
      });
  }

  /**
   * Hooks the renderer's inspector so every render pass is named as it begins (shadow map, scene, output
   * transform, other full-screen pass). Wraps rather than replaces it, so a Three.js inspector keeps working;
   * a newly assigned inspector is hooked on the next frame.
   */
  #watchGpuPasses(): void {
    const inspector = (this.renderer as { inspector?: { beginRender?: (...args: any[]) => unknown } } | undefined)?.inspector;
    if (!inspector || typeof inspector.beginRender !== 'function' || this.#gpuPassInspectors.has(inspector)) return;
    this.#gpuPassInspectors.add(inspector);
    const begin = inspector.beginRender.bind(inspector);
    const recorder = this.#gpuPasses;
    inspector.beginRender = (uid: string, scene: any, camera: unknown, renderTarget: any) => {
      recorder.record(uid, scene, renderTarget);
      return begin(uid, scene, camera, renderTarget);
    };
  }

  /**
   * Splits the readback that just resolved into frames and passes. Three.js keeps the batch in its render query
   * pool's `timestamps` map (uid to ms) until the next readback; a renderer without that map has no per-pass data.
   */
  #recordGpuPasses(renderer: WebGPURenderer, totalMs: number): void {
    const timestamps = (renderer as unknown as { backend?: { timestampQueryPool?: { render?: { timestamps?: unknown } } } })
      .backend?.timestampQueryPool?.render?.timestamps;
    if (!(timestamps instanceof Map)) return;
    const batch = this.#gpuPasses.attribute(timestamps as ReadonlyMap<string, number>);
    const last = batch.frames.at(-1);
    // Three.js reports the sum of the batch's last frame; compare only when that frame survived attribution.
    const totalMatches = last && last.frame === batch.lastBatchFrame ? Math.abs(last.totalMs - totalMs) <= 1e-6 : null;
    this.fpsController.recordGpuPasses({ batch, totalMatches });
  }

  public setSpeedFactor(timeSpeed: number) {
    this.speedFactor$.next(timeSpeed);
  }
  public setFPSLimit(fpsLimit: number) {
    if (fpsLimit === 0) this.fpsController.fpsLimitInterval = 0;
    else this.fpsController.fpsLimitInterval = 1000 / fpsLimit;
  }

  public switchCamera(newCamera: Camera) {
    this.camera$.next(newCamera);

    if (newCamera instanceof PerspectiveCamera && this.canvas) {
      newCamera.aspect = this.width / this.height;
      newCamera.updateProjectionMatrix();
    } else if (newCamera instanceof OrthographicCamera) {
      newCamera.updateProjectionMatrix();
    }

    // EffectComposerComponent subscribes to camera$ and updates its RenderPass camera

    // Trigger resize to adjust ortho frustum if needed
    this.onResize(this.width, this.height);

    // Render the scene with the composer instead of the renderer
    this.render(this.fpsController.lastRenderTime, true);
  }
}

/**
 * The custom elements (Angular components) from the page down to `element`,
 * e.g. `app-universe > app-system-map > group`, for a warning a person can
 * trace back to a template.
 */
function elementPath(element: Element): string {
  const tags: string[] = [];
  for (let node: Element | null = element; node && tags.length < 8; node = node.parentElement) {
    const tag = node.tagName.toLowerCase();
    if (node === element || tag.includes('-')) tags.unshift(tag);
  }
  return tags.join(' > ');
}
