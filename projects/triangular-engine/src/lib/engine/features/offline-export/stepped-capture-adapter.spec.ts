import { Subject } from 'rxjs';
import {
  createSteppedCaptureAdapter,
  registerSteppedCaptureAdapter,
  STEPPED_CAPTURE_GLOBAL_KEY,
  type ISteppedCaptureRegistry,
  type SteppedCaptureEngine,
} from './stepped-capture-adapter';

function createFakeEngine(initialLoopRunning = true) {
  let stepping = false;
  let loopRunning = initialLoopRunning;
  let clockMs = 0;
  let contextLost = false;
  const error$ = new Subject<{ phase: string; error: unknown }>();
  const steppedDeltas: number[] = [];

  const engine: SteppedCaptureEngine = {
    get isStepping() {
      return stepping;
    },
    get isLoopRunning() {
      return loopRunning;
    },
    isContextLost: () => contextLost,
    error$,
    beginStepping(startMs = 0) {
      loopRunning = false;
      stepping = true;
      clockMs = startMs;
    },
    stepFrame(deltaMs: number) {
      if (!stepping) this.beginStepping(clockMs);
      steppedDeltas.push(deltaMs);
      clockMs += deltaMs;
      return clockMs;
    },
    endStepping() {
      stepping = false;
    },
    startAnimationLoop() {
      loopRunning = true;
    },
  };

  return {
    engine,
    steppedDeltas,
    setContextLost: (lost: boolean) => {
      contextLost = lost;
    },
    emitError: (phase: string, error: unknown) => error$.next({ phase, error }),
  };
}

describe('stepped capture adapter', () => {
  it('steps frames, invokes afterStep, and restores previous animation loop state on end()', () => {
    const fake = createFakeEngine(true);
    const seenFrames: number[] = [];
    const adapter = createSteppedCaptureAdapter(fake.engine, {
      afterStep: (state) => seenFrames.push(state.frameIndex),
    });

    const started = adapter.begin(0);
    expect(started.stepping).toBeTrue();
    expect(fake.engine.isLoopRunning).toBeFalse();

    const f1 = adapter.step(1000 / 30);
    const f2 = adapter.step(1000 / 30);
    expect(f1.frameIndex).toBe(1);
    expect(f2.frameIndex).toBe(2);
    expect(f2.simMs).toBeCloseTo(2000 / 30, 5);
    expect(seenFrames).toEqual([1, 2]);

    adapter.end();
    expect(fake.engine.isStepping).toBeFalse();
    expect(fake.engine.isLoopRunning).toBeTrue();
  });

  it('leaves the loop stopped on end() when the engine was not running before begin()', () => {
    const fake = createFakeEngine(false);
    const adapter = createSteppedCaptureAdapter(fake.engine);

    adapter.begin(0);
    adapter.step(16);
    adapter.end();

    expect(fake.engine.isStepping).toBeFalse();
    expect(fake.engine.isLoopRunning).toBeFalse();
  });

  it('throws on WebGL context loss and on uncaught engine phase errors', () => {
    const fake = createFakeEngine(true);
    const adapter = createSteppedCaptureAdapter(fake.engine);
    adapter.begin(0);

    fake.setContextLost(true);
    expect(() => adapter.step(33.33)).toThrowError(/context lost/i);
    fake.setContextLost(false);

    const origStep = fake.engine.stepFrame.bind(fake.engine);
    fake.engine.stepFrame = (dt: number) => {
      fake.emitError('tick$', new Error('boom'));
      return origStep(dt);
    };
    expect(() => adapter.step(33.33)).toThrowError(/tick\$: boom/);
    adapter.end();
  });

  it('registers on a target global and cleans up on dispose()', () => {
    const fake = createFakeEngine(true);
    const host: Record<string, unknown> = {};
    const dispose = registerSteppedCaptureAdapter(fake.engine, { id: 'main' }, host);

    const reg = host[STEPPED_CAPTURE_GLOBAL_KEY] as ISteppedCaptureRegistry;
    expect(reg).toBeDefined();
    expect(reg.id).toBe('main');
    reg.begin(0);
    expect(reg.step(25).frameIndex).toBe(1);

    dispose();
    expect(host[STEPPED_CAPTURE_GLOBAL_KEY]).toBeUndefined();
    expect(fake.engine.isLoopRunning).toBeTrue();
  });
});
