import type { Subscription } from 'rxjs';
import type { EngineService } from '../../services/engine.service';

/** Global key used by {@link registerSteppedCaptureAdapter} for opt-in external recorder integration. */
export const STEPPED_CAPTURE_GLOBAL_KEY = '__triangularSteppedCapture';

/** Minimal engine surface required by {@link createSteppedCaptureAdapter}. */
export type SteppedCaptureEngine = Pick<
  EngineService,
  'beginStepping' | 'stepFrame' | 'endStepping' | 'startAnimationLoop' | 'isStepping' | 'error$'
> & {
  readonly isContextLost: () => boolean;
  readonly isLoopRunning?: boolean;
};

/** Snapshot returned after `begin()`, `step()`, or `state()`. */
export interface ISteppedCaptureState {
  readonly frameIndex: number;
  readonly simMs: number;
  readonly stepping: boolean;
  readonly contextLost: boolean;
  readonly errors: readonly string[];
}

/** Options for {@link createSteppedCaptureAdapter} and {@link registerSteppedCaptureAdapter}. */
export interface ISteppedCaptureAdapterOptions {
  /** Optional scene identifier when registering multiple scenes on the same page. Defaults to `'default'`. */
  readonly id?: string;
  /** Optional callback invoked after each `engine.stepFrame(deltaMs)` (e.g., to flush Angular change detection/HUD). */
  readonly afterStep?: (state: ISteppedCaptureState) => void;
  /** Whether to throw on the first uncaught engine error emitted during `step()`. Defaults to `true`. */
  readonly failOnError?: boolean;
}

/** External frame-stepping adapter exposed by an explicitly opted-in scene. */
export interface ISteppedCaptureAdapter {
  readonly id: string;
  /** Enter stepping mode, capturing prior animation-loop state so {@link end} can restore it. */
  begin(startMs?: number): ISteppedCaptureState;
  /** Advance the engine by `deltaMs` and render one frame; throws on WebGL context loss or uncaught engine error. */
  step(deltaMs: number): ISteppedCaptureState;
  /** Exit stepping mode, unsubscribe error tracking, and restore the prior animation loop state. */
  end(): void;
  /** Read the current frame index, simulation clock, context state, and captured errors. */
  state(): ISteppedCaptureState;
}

/** Global registry installed on `globalThis[STEPPED_CAPTURE_GLOBAL_KEY]` when a scene opts in. */
export interface ISteppedCaptureRegistry extends ISteppedCaptureAdapter {
  readonly scenes: Readonly<Record<string, ISteppedCaptureAdapter>>;
}

/**
 * Create an opt-in stepped-capture adapter around an {@link EngineService}.
 *
 * Restores the engine's previous live animation loop when {@link ISteppedCaptureAdapter.end}
 * is called, checks WebGL context loss, surfaces uncaught `error$` phase failures, and lets
 * the scene flush UI bindings after each stepped frame without exposing Angular dev globals.
 */
export function createSteppedCaptureAdapter(
  engine: SteppedCaptureEngine,
  options: ISteppedCaptureAdapterOptions = {},
): ISteppedCaptureAdapter {
  const id = options.id ?? 'default';
  const failOnError = options.failOnError ?? true;
  let frameIndex = 0;
  let simMs = 0;
  let wasLoopRunning = false;
  let active = false;
  let errorSub: Subscription | undefined;
  const errors: string[] = [];

  const snapshot = (): ISteppedCaptureState => ({
    frameIndex,
    simMs,
    stepping: active && engine.isStepping,
    contextLost: engine.isContextLost(),
    errors: [...errors],
  });

  const attachErrorListener = (): void => {
    errorSub?.unsubscribe();
    errorSub = engine.error$.subscribe(({ phase, error }) => {
      const detail = error instanceof Error ? error.message : String(error);
      errors.push(`${phase}: ${detail}`);
    });
  };

  return {
    id,
    begin(startMs = 0): ISteppedCaptureState {
      if (!Number.isFinite(startMs) || startMs < 0) {
        throw new Error(`begin(startMs) expects a finite non-negative number, received ${startMs}`);
      }
      if (!active) {
        wasLoopRunning = Boolean(engine.isLoopRunning);
      }
      active = true;
      frameIndex = 0;
      simMs = startMs;
      errors.length = 0;
      attachErrorListener();
      engine.beginStepping(startMs);
      return snapshot();
    },
    step(deltaMs: number): ISteppedCaptureState {
      if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
        throw new Error(`step(deltaMs) expects a finite positive number, received ${deltaMs}`);
      }
      if (engine.isContextLost()) {
        throw new Error('Stepped capture aborted: WebGL/WebGPU context lost');
      }
      if (!active) {
        this.begin(0);
      }
      const beforeErrors = errors.length;
      simMs = engine.stepFrame(deltaMs);
      frameIndex += 1;
      const state = snapshot();
      options.afterStep?.(state);
      if (failOnError && errors.length > beforeErrors) {
        throw new Error(`Stepped capture engine error at frame ${frameIndex}: ${errors.slice(beforeErrors).join('; ')}`);
      }
      return state;
    },
    end(): void {
      if (!active && !engine.isStepping) return;
      const resumeLoop = wasLoopRunning;
      active = false;
      wasLoopRunning = false;
      errorSub?.unsubscribe();
      errorSub = undefined;
      engine.endStepping();
      if (resumeLoop && !engine.isContextLost()) {
        engine.startAnimationLoop();
      }
    },
    state: snapshot,
  };
}

/**
 * Register an opt-in stepped-capture adapter on `globalThis[STEPPED_CAPTURE_GLOBAL_KEY]`.
 *
 * Returns a `dispose()` callback (wire it to `DestroyRef.onDestroy`) that ends any active
 * stepping session and unregisters only this scene instance.
 */
export function registerSteppedCaptureAdapter(
  engine: SteppedCaptureEngine,
  options: ISteppedCaptureAdapterOptions = {},
  target: Record<string, unknown> = globalThis as Record<string, unknown>,
): () => void {
  const adapter = createSteppedCaptureAdapter(engine, options);
  const existing = target[STEPPED_CAPTURE_GLOBAL_KEY] as { scenes?: Record<string, ISteppedCaptureAdapter> } | undefined;
  const scenes: Record<string, ISteppedCaptureAdapter> = existing?.scenes ? { ...existing.scenes } : {};
  scenes[adapter.id] = adapter;

  const publish = (primary: ISteppedCaptureAdapter | undefined): void => {
    if (!primary) {
      delete target[STEPPED_CAPTURE_GLOBAL_KEY];
      return;
    }
    const registry: ISteppedCaptureRegistry = {
      id: primary.id,
      begin: (startMs) => primary.begin(startMs),
      step: (deltaMs) => primary.step(deltaMs),
      end: () => primary.end(),
      state: () => primary.state(),
      scenes: { ...scenes },
    };
    target[STEPPED_CAPTURE_GLOBAL_KEY] = registry;
  };

  publish(adapter);

  return () => {
    adapter.end();
    if (scenes[adapter.id] === adapter) {
      delete scenes[adapter.id];
    }
    const remaining = Object.values(scenes);
    publish(remaining.length ? remaining[remaining.length - 1] : undefined);
  };
}
