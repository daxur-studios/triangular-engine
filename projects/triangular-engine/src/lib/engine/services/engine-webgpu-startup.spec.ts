import type { MockInstance } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Color, Vector2, WebGLRenderer } from 'three';
import { pass } from 'three/tsl';
import { RenderPipeline, WebGPURenderer } from 'three/webgpu';
import { EngineService, provideTriangularEngine } from './engine.service';

describe('EngineService WebGPU startup rendering', () => {
  let service: EngineService;
  let safeEmit: MockInstance;
  let createGl: MockInstance;

  beforeEach(() => {
    // Don't allocate a real WebGL context just to replace it with a stub.
    // Its delayed context-loss event would reach the replacement renderer.
    const initial = {
      dispose: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(),
      getDrawingBufferSize: vi.fn((target: Vector2) => target.set(0, 0)),
    } as unknown as WebGLRenderer;
    createGl = vi.spyOn(EngineService.prototype, 'createWebGlRenderer').mockReturnValue(initial);
    TestBed.configureTestingModule({ providers: [provideTriangularEngine()] });
    // A real instance is needed: render() calls the private #collectGpuTiming(), which
    // a plain object cannot provide.
    service = TestBed.inject(EngineService);
    safeEmit = vi.spyOn(service as any, 'safeEmit').mockImplementation(() => undefined);
  });

  function useRenderer(initialized: boolean) {
    // No GPU needed: stub the renderer and exercise early camera/resize render calls.
    const renderer = Object.create(WebGPURenderer.prototype);
    Object.defineProperty(renderer, 'initialized', { value: initialized, configurable: true });
    renderer.info = { reset: vi.fn() };
    renderer.render = vi.fn();
    renderer.getDrawingBufferSize = (target: Vector2) => target.set(300, 150);
    service.renderer = renderer;
    return renderer;
  }

  it('keeps WebGPURenderer when requested even without a native GPU check', () => {
    const gpu = {} as WebGPURenderer;
    const createGpu = vi.spyOn(service, 'createWebGpuRenderer').mockReturnValue(gpu);
    createGl.mockClear();
    expect((service as any).initRenderer({ preferredRenderer: 'webgpu' })).toBe(gpu);
    expect(createGpu).toHaveBeenCalled();
    expect(createGl).not.toHaveBeenCalled();
  });

  it('reports a failed initialization and does not start a blank render loop', async () => {
    const renderer = useRenderer(false);
    const error = new Error('adapter unavailable');
    renderer.init = vi.fn().mockRejectedValue(error);
    const startLoop = vi.spyOn(service, 'startLoop').mockResolvedValue(undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const errors: unknown[] = [];
    service.error$.subscribe((event) => errors.push(event));
    service.onComponentInit();
    await new Promise((resolve) => setTimeout(resolve));
    expect(startLoop).not.toHaveBeenCalled();
    expect(errors).toEqual([{ phase: 'renderer-init', error }]);
  });

  describe('createWebGpuRenderer', () => {
    it('initializes the recreated renderer and reuses the init for onComponentInit', async () => {
      const init = vi.spyOn(WebGPURenderer.prototype, 'init').mockResolvedValue(undefined as any);
      const first = service.createWebGpuRenderer();
      const second = service.createWebGpuRenderer();
      expect(init).toHaveBeenCalledTimes(2);
      expect(init.mock.contexts.at(-1)).toBe(second);
      expect(init.mock.contexts[0]).toBe(first);
      const startLoop = vi.spyOn(service, 'startLoop').mockResolvedValue(undefined);
      service.onComponentInit();
      await new Promise((resolve) => setTimeout(resolve));
      expect(init).toHaveBeenCalledTimes(2);
      expect(startLoop).toHaveBeenCalledTimes(1);
    });

    it('reports a rejected init on error$ with phase renderer-init', async () => {
      const error = new Error('adapter unavailable');
      vi.spyOn(WebGPURenderer.prototype, 'init').mockRejectedValue(error);
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const errors: unknown[] = [];
      service.error$.subscribe((event) => errors.push(event));
      service.createWebGpuRenderer();
      await new Promise((resolve) => setTimeout(resolve));
      expect(errors).toEqual([{ phase: 'renderer-init', error }]);
    });

    it('keeps a single resolution$ subscription across recreations', () => {
      vi.spyOn(WebGPURenderer.prototype, 'init').mockResolvedValue(undefined as any);
      const before = service.resolution$.observers.length;
      service.createWebGpuRenderer();
      service.createWebGpuRenderer();
      service.createWebGpuRenderer();
      expect(service.resolution$.observers.length).toBe(before + 1);
    });
  });

  it('defers even forced resize/camera frames until the backend is initialized', () => {
    const renderer = useRenderer(false);
    service.render(1, true);
    expect(renderer.render).not.toHaveBeenCalled();
    expect(renderer.info.reset).not.toHaveBeenCalled();
    expect(safeEmit).not.toHaveBeenCalled();
  });

  it('renders and publishes completion once initialization finishes', () => {
    const renderer = useRenderer(true);
    service.render(1, true);
    expect(renderer.render).toHaveBeenCalledWith(service.scene, service.camera);
    expect(safeEmit).toHaveBeenCalled();
    expect(service.fpsController.lastRenderTime).toBe(1);
  });

  describe('offline steps', () => {
    it('renders new scene pixels through a real PassNode within one browser task', async ({ skip }) => {
      // Exercise the same node cache on the WebGL backend in headless browsers.
      const gl = service.canvas.getContext('webgl2');
      if (!gl) return skip('WebGL2 unavailable');
      const renderer = new WebGPURenderer({ canvas: service.canvas, forceWebGL: true });
      await renderer.init();
      renderer.setSize(8, 8);
      service.renderer = renderer;
      const pipeline = new RenderPipeline(renderer, pass(service.scene, service.camera));
      service.renderPipeline = { render: () => pipeline.render(), setSize: () => {} };
      const sample = (color: number) => {
        service.scene.background = new Color(color);
        service.stepFrame(40);
        const rgba = new Uint8Array(4);
        gl.readPixels(4, 4, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        return Array.from(rgba.slice(0, 3));
      };
      try {
        expect(sample(0xff0000)).toEqual([255, 0, 0]);
        expect(sample(0x00ff00)).toEqual([0, 255, 0]);
      } finally {
        service.endStepping();
        pipeline.dispose();
        renderer.dispose();
      }
    });

    it('refreshes frame-cached passes before each tick, even without browser frames', () => {
      const renderer = useRenderer(true);
      renderer.setAnimationLoop = vi.fn();
      const frame = { frameId: 7, time: 45, deltaTime: 0, lastTime: 45000 };
      renderer._nodes = { nodeFrame: frame };
      let started = false;
      renderer._animation = { start() {
        if (!started) frame.frameId++;
        started = true;
      } };
      const views: number[][] = [];
      renderer.render.mockImplementation(() => {
        expect(renderer.info.frame).toBe(frame.frameId);
        views.push([frame.frameId, frame.time, frame.deltaTime]);
      });

      service.beginStepping(1000);
      service.stepFrame(40);
      service.stepFrame(0);
      // Three's internal refresh ran while the exporter yielded to the browser.
      frame.frameId++;
      frame.time += 5;
      service.stepFrame(10);
      expect(views).toEqual([[8, 1.04, 0.04], [9, 1.04, 0], [11, 1.05, 0.01]]);
      expect(frame.lastTime).toBeUndefined();
      service.startAnimationLoop();
      expect(service.isStepping).toBe(false);
      expect(service.fpsController.lastRenderTime).toBe(-1);
    });

    it('fails loudly on an incompatible Three.js clock instead of reusing a stale frame', () => {
      const renderer = useRenderer(true);
      renderer.setAnimationLoop = vi.fn();
      expect(() => service.stepFrame(10)).toThrowError(/Three.js frame clock/);
      expect(renderer.render).not.toHaveBeenCalled();
    });
  });

  describe('zero-size drawing buffer', () => {
    function useSizedRenderer(proto: object, size: { width: number; height: number }) {
      const renderer = Object.create(proto);
      Object.defineProperty(renderer, 'initialized', { value: true, configurable: true });
      renderer.info = { reset: vi.fn() };
      renderer.render = vi.fn();
      renderer.resolveTimestampsAsync = vi.fn()
        .mockResolvedValue(1);
      renderer.getDrawingBufferSize = (target: Vector2) => target.set(size.width, size.height);
      service.renderer = renderer;
      return renderer;
    }

    for (const [name, proto] of [
      ['WebGPU', WebGPURenderer.prototype],
      ['WebGL', WebGLRenderer.prototype],
    ] as const) {
      it(`skips ${name} render and timestamp resolve at 0x0, then resumes with a real size`, () => {
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({
          providers: [provideTriangularEngine({ gpuTiming: true })],
        });
        service = TestBed.inject(EngineService);
        safeEmit = vi.spyOn(service as any, 'safeEmit').mockImplementation(() => undefined);
        const size = { width: 0, height: 0 };
        const renderer = useSizedRenderer(proto, size);

        service.render(1, true);
        size.width = 300; // a collapsed height still leaves nothing to draw
        service.render(2, true);
        expect(renderer.render).not.toHaveBeenCalled();
        expect(renderer.resolveTimestampsAsync).not.toHaveBeenCalled();
        expect(safeEmit).not.toHaveBeenCalled();

        size.height = 150;
        service.render(3, true);
        expect(renderer.render).toHaveBeenCalledTimes(1);
        expect(renderer.resolveTimestampsAsync).toHaveBeenCalledTimes(1);
        expect(service.fpsController.lastRenderTime).toBe(3);
      });
    }
  });
});
