import { TestBed } from '@angular/core/testing';
import { Mesh, BoxGeometry, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three';
import { EngineService, ScreenshotService, inspectScene } from 'triangular-engine';
import type { AgentModelContext, AgentTool, AgentToolsWindowHandle } from './agent-tool.model';
import { AGENT_TOOLS_WINDOW_KEY, AgentToolRegistry, provideAgentTools } from './agent-tool-registry';
import {
  ENGINE_AGENT_TOOL_NAMES,
  EngineAgentToolHost,
  describeCamera,
  fitResolution,
  injectEngineAgentTools,
  type EngineAgentTarget,
} from './engine-agent-tools';

class FakeModelContext implements AgentModelContext {
  readonly tools = new Map<string, AgentTool>();
  registerTool(tool: AgentTool, options?: { signal?: AbortSignal }): void {
    this.tools.set(tool.name, tool);
    options?.signal?.addEventListener('abort', () => this.tools.delete(tool.name));
  }
}

function echoTool(name = 'echo'): AgentTool {
  return {
    name,
    description: 'Echoes its input.',
    inputSchema: { type: 'object', properties: {} },
    execute: (input) => ({ content: [{ type: 'text', text: JSON.stringify(input) }] }),
  };
}

function fakeTarget(label: string, meshName: string): EngineAgentTarget {
  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 2, 0.1, 500);
  camera.position.set(0, 2, 10);
  const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  mesh.name = meshName;
  scene.add(mesh, camera);
  return {
    label,
    inspect: (options) => inspectScene({ scene, camera }, options),
    telemetry: () => `fps for ${label}`,
    camera: () => camera,
    screenshot: async ({ format }) => new Blob([new Uint8Array([1, 2, 3])], { type: format }),
  };
}

function setup(options: Parameters<typeof provideAgentTools>[0] = {}) {
  const modelContext = new FakeModelContext();
  TestBed.configureTestingModule({
    providers: [provideAgentTools({ modelContext, exposeOnWindow: false, ...options })],
  });
  return { modelContext, registry: TestBed.inject(AgentToolRegistry) };
}

describe('AgentToolRegistry', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('forwards tools to the WebMCP runtime and removes them on unregister', async () => {
    const { modelContext, registry } = setup();
    const remove = registry.register(echoTool());

    expect(registry.hasModelContext).toBe(true);
    expect(modelContext.tools.has('echo')).toBe(true);
    expect(registry.list().map((tool) => tool.name)).toEqual(['echo']);

    const result = await registry.call('echo', { a: 1 });
    expect(result.content[0]).toEqual({ type: 'text', text: '{"a":1}' });

    remove();
    expect(registry.has('echo')).toBe(false);
    expect(modelContext.tools.has('echo')).toBe(false);
  });

  it('rejects duplicate names and returns error results instead of throwing', async () => {
    const { registry } = setup();
    registry.register(echoTool());
    expect(() => registry.register(echoTool())).toThrowError(/already registered/);

    registry.register({ ...echoTool('boom'), execute: () => { throw new Error('bad input'); } });
    const failed = await registry.call('boom');
    expect(failed.isError).toBe(true);
    expect(failed.content[0]).toEqual({ type: 'text', text: 'Tool "boom" failed: bad input' });

    const unknown = await registry.call('missing');
    expect(unknown.isError).toBe(true);
    expect((unknown.content[0] as { text: string }).text).toContain('echo, boom');
  });

  it('guards a tool the WebMCP runtime calls directly', async () => {
    const { modelContext, registry } = setup();
    registry.register({
      ...echoTool('forward-boom'),
      execute: () => {
        throw new Error('runtime boom');
      },
    });

    const forwarded = modelContext.tools.get('forward-boom');
    expect(forwarded).toBeDefined();
    const result = await forwarded!.execute({});
    expect(result.isError).toBe(true);
    expect((result.content[0] as { text: string }).text).toContain('runtime boom');
  });

  it('works without a WebMCP runtime', () => {
    const { registry } = setup({ modelContext: false });
    registry.register(echoTool());
    expect(registry.hasModelContext).toBe(false);
    expect(registry.has('echo')).toBe(true);
  });

  it('exposes a window handle when asked and removes it on destroy', async () => {
    setup({ exposeOnWindow: true });
    const registry = TestBed.inject(AgentToolRegistry);
    registry.register(echoTool());
    const handle = (globalThis as Record<string, unknown>)[AGENT_TOOLS_WINDOW_KEY] as AgentToolsWindowHandle;

    expect(handle.list().map((tool) => tool.name)).toEqual(['echo']);
    expect((await handle.call('echo', { b: 2 })).content[0]).toEqual({ type: 'text', text: '{"b":2}' });

    TestBed.resetTestingModule();
    expect((globalThis as Record<string, unknown>)[AGENT_TOOLS_WINDOW_KEY]).toBeUndefined();
  });
});

describe('EngineAgentToolHost', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('registers the engine tools with the first scene and removes them with the last', () => {
    const { modelContext, registry } = setup();
    const host = TestBed.inject(EngineAgentToolHost);

    const removeA = host.add(fakeTarget('a', 'cube-a'));
    const removeB = host.add(fakeTarget('b', 'cube-b'));
    expect(registry.list().map((tool) => tool.name)).toEqual([...ENGINE_AGENT_TOOL_NAMES]);
    expect([...modelContext.tools.keys()]).toEqual([...ENGINE_AGENT_TOOL_NAMES]);
    for (const tool of registry.list()) expect(tool.annotations?.readOnlyHint).toBe(true);

    removeA();
    expect(registry.has('scene_inspect')).toBe(true);
    removeB();
    expect(registry.list()).toEqual([]);
    expect(modelContext.tools.size).toBe(0);
  });

  it('picks the latest scene by default and a named one on request', async () => {
    const { registry } = setup();
    const host = TestBed.inject(EngineAgentToolHost);
    host.add(fakeTarget('a', 'cube-a'));
    host.add(fakeTarget('b', 'cube-b'));

    const latest = await registry.call('scene_inspect');
    expect(JSON.stringify(latest.structuredContent)).toContain('cube-b');

    const named = await registry.call('scene_inspect', { engine: 'a', detail: 'standard', includeBounds: true });
    const snapshot = named.structuredContent as { objects: Array<{ name: string; bounds?: unknown }> };
    expect(snapshot.objects.find((object) => object.name === 'cube-a')?.bounds).toBeDefined();

    const missing = await registry.call('engine_telemetry', { engine: 'c' });
    expect(missing.isError).toBe(true);
    expect((missing.content[0] as { text: string }).text).toContain('a, b');

    const telemetry = await registry.call('engine_telemetry', { engine: 'a' });
    expect(telemetry.content[0]).toEqual({ type: 'text', text: 'fps for a' });

    expect(() => host.add(fakeTarget('a', 'again'))).toThrowError(/already registered/);
    expect(() => host.add(fakeTarget('  ', 'blank'))).toThrowError(/non-empty label/);
  });

  it('returns camera state and screenshots as MCP blocks', async () => {
    const { registry } = setup();
    TestBed.inject(EngineAgentToolHost).add(fakeTarget('a', 'cube-a'));

    const camera = await registry.call('camera_get');
    expect(camera.structuredContent).toEqual(
      expect.objectContaining({ type: 'PerspectiveCamera', position: { x: 0, y: 2, z: 10 }, fov: 50 }),
    );

    const shot = await registry.call('scene_screenshot', { format: 'image/png' });
    expect(shot.content[0]).toEqual({ type: 'image', data: btoa('\u0001\u0002\u0003'), mimeType: 'image/png' });
  });

  it('reports screenshots turned off for a scene without a capture function', async () => {
    const { registry } = setup();
    const target = fakeTarget('a', 'cube-a');
    delete target.screenshot;
    TestBed.inject(EngineAgentToolHost).add(target);

    const shot = await registry.call('scene_screenshot');
    expect(shot.isError).toBe(true);
  });

  it('bounds a large scene by default and through maxObjects', async () => {
    const { registry } = setup();
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    for (let index = 0; index < 300; index++) {
      const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
      mesh.name = `mesh-${index}`;
      scene.add(mesh);
    }
    TestBed.inject(EngineAgentToolHost).add({
      label: 'big',
      inspect: (options) => inspectScene({ scene, camera }, options),
      telemetry: () => 'big',
      camera: () => camera,
    });

    const brief = await registry.call('scene_inspect');
    const snapshot = brief.structuredContent as {
      objects: unknown[];
      scene: { totalObjectCount: number; truncated: boolean };
    };
    expect(snapshot.objects.length).toBe(24);
    expect(snapshot.scene.totalObjectCount).toBe(300);
    expect(snapshot.scene.truncated).toBe(true);

    const capped = await registry.call('scene_inspect', { detail: 'deep', maxObjects: 40 });
    expect((capped.structuredContent as { objects: unknown[] }).objects.length).toBe(40);
  });

  it('keeps the engine tool names reserved for the engine', () => {
    const { registry } = setup();
    TestBed.inject(EngineAgentToolHost).add(fakeTarget('a', 'cube-a'));
    expect(() => registry.register(echoTool('scene_inspect'))).toThrowError(/already registered/);
  });
});

describe('injectEngineAgentTools', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('registers the injected engine and removes it when the injector is destroyed', async () => {
    const scene = new Scene();
    const camera = new PerspectiveCamera(55, 1.5, 0.1, 100);
    const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    mesh.name = 'wired-mesh';
    scene.add(mesh);
    const fakeEngine = {
      instance: 7,
      scene,
      camera,
      renderer: undefined,
      width: 800,
      height: 600,
      fpsController: { formatTelemetryForAgent: () => 'wired telemetry' },
    } as unknown as EngineService;
    const capture = vi.fn()
      .mockResolvedValue(new Blob([new Uint8Array([9])], { type: 'image/png' }));

    TestBed.configureTestingModule({
      providers: [
        provideAgentTools({ modelContext: false, exposeOnWindow: false }),
        { provide: EngineService, useValue: fakeEngine },
        { provide: ScreenshotService, useValue: { capture } },
      ],
    });

    const registry = TestBed.inject(AgentToolRegistry);
    const label = TestBed.runInInjectionContext(() => injectEngineAgentTools({ label: 'wired' }));
    expect(label).toBe('wired');
    expect(registry.list().map((tool) => tool.name)).toEqual([...ENGINE_AGENT_TOOL_NAMES]);

    const inspected = await registry.call('scene_inspect');
    expect(JSON.stringify(inspected.structuredContent)).toContain('wired-mesh');
    expect((await registry.call('engine_telemetry')).content[0]).toEqual({ type: 'text', text: 'wired telemetry' });

    await registry.call('scene_screenshot', { maxSize: 400, format: 'image/png' });
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({ engine: fakeEngine, resolution: { width: 400, height: 300 } }),
    );

    TestBed.resetTestingModule();
    expect(registry.list()).toEqual([]);
  });
});

describe('engine agent tool helpers', () => {
  it('fits a viewport inside the size limit, keeping its aspect ratio', () => {
    expect(fitResolution(1920, 1080, 768)).toEqual({ width: 768, height: 432 });
    expect(fitResolution(400, 300, 768)).toEqual({ width: 400, height: 300 });
    expect(fitResolution(0, 0, 768)).toEqual({ width: 1, height: 1 });
  });

  it('describes the camera look direction in world space', () => {
    const camera = new PerspectiveCamera();
    camera.lookAt(1, 0, 0);
    expect(describeCamera(camera).forward).toEqual({ x: 1, y: 0, z: 0 });
  });
});
