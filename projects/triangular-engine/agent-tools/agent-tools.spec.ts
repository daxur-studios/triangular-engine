import { TestBed } from '@angular/core/testing';
import { Mesh, BoxGeometry, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three';
import { inspectScene } from 'triangular-engine';
import type { AgentModelContext, AgentTool, AgentToolsWindowHandle } from './agent-tool.model';
import { AGENT_TOOLS_WINDOW_KEY, AgentToolRegistry, provideAgentTools } from './agent-tool-registry';
import {
  ENGINE_AGENT_TOOL_NAMES,
  EngineAgentTarget,
  EngineAgentToolHost,
  describeCamera,
  fitResolution,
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

    expect(registry.hasModelContext).toBeTrue();
    expect(modelContext.tools.has('echo')).toBeTrue();
    expect(registry.list().map((tool) => tool.name)).toEqual(['echo']);

    const result = await registry.call('echo', { a: 1 });
    expect(result.content[0]).toEqual({ type: 'text', text: '{"a":1}' });

    remove();
    expect(registry.has('echo')).toBeFalse();
    expect(modelContext.tools.has('echo')).toBeFalse();
  });

  it('rejects duplicate names and returns error results instead of throwing', async () => {
    const { registry } = setup();
    registry.register(echoTool());
    expect(() => registry.register(echoTool())).toThrowError(/already registered/);

    registry.register({ ...echoTool('boom'), execute: () => { throw new Error('bad input'); } });
    const failed = await registry.call('boom');
    expect(failed.isError).toBeTrue();
    expect(failed.content[0]).toEqual({ type: 'text', text: 'Tool "boom" failed: bad input' });

    const unknown = await registry.call('missing');
    expect(unknown.isError).toBeTrue();
    expect((unknown.content[0] as { text: string }).text).toContain('echo, boom');
  });

  it('works without a WebMCP runtime', () => {
    const { registry } = setup({ modelContext: false });
    registry.register(echoTool());
    expect(registry.hasModelContext).toBeFalse();
    expect(registry.has('echo')).toBeTrue();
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
    for (const tool of registry.list()) expect(tool.annotations?.readOnlyHint).toBeTrue();

    removeA();
    expect(registry.has('scene_inspect')).toBeTrue();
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
    expect(missing.isError).toBeTrue();
    expect((missing.content[0] as { text: string }).text).toContain('a, b');

    const telemetry = await registry.call('engine_telemetry', { engine: 'a' });
    expect(telemetry.content[0]).toEqual({ type: 'text', text: 'fps for a' });

    expect(() => host.add(fakeTarget('a', 'again'))).toThrowError(/already registered/);
  });

  it('returns camera state and screenshots as MCP blocks', async () => {
    const { registry } = setup();
    TestBed.inject(EngineAgentToolHost).add(fakeTarget('a', 'cube-a'));

    const camera = await registry.call('camera_get');
    expect(camera.structuredContent).toEqual(
      jasmine.objectContaining({ type: 'PerspectiveCamera', position: { x: 0, y: 2, z: 10 }, fov: 50 }),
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
    expect(shot.isError).toBeTrue();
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
