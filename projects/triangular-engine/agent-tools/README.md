# triangular-engine/agent-tools

Lets an AI agent ask a running page what its 3D scene contains, how fast it runs, where the camera is and what it
shows, through tools instead of screenshots of the HUD or DOM parsing. A game adds its own domain tools (saves,
missions, parts) to the same registry.

```ts
import { injectEngineAgentTools, AgentToolRegistry, provideAgentTools } from 'triangular-engine/agent-tools';
```

No extra peer dependency. Read-only so far ([Plan 092](../../../docs/plans/092_agent-tools-bridge.md) tracks write tools).

## Engine tools

Call `injectEngineAgentTools()` in the component that provides `EngineService`:

```ts
@Component({
  selector: 'app-my-scene',
  imports: [EngineModule],
  providers: [EngineService.provide({ showFPS: true })],
  template: `<scene [showFps]="true">…</scene>`,
})
export class MySceneComponent {
  readonly agentLabel = injectEngineAgentTools({ label: 'main' });
}
```

That registers four tools for as long as the component lives:

| Tool | Returns |
| --- | --- |
| `scene_inspect` | Bounded JSON from `inspectScene()`: object names, types, world positions, visibility, optional bounds, camera, draw counts and warnings (zero scale, missing material, duplicate names). Inputs: `detail` (`brief` / `standard` / `deep`), `maxObjects`, `nameIncludes`, `objectId`, `visibleOnly`, `includeBounds`. |
| `engine_telemetry` | The `formatTelemetryForAgent()` markdown: FPS, spikes, backend, resolution, likely slowdown cause. |
| `camera_get` | Camera type, world position, look direction, quaternion and lens settings. |
| `scene_screenshot` | An MCP image block of the current view without HUD overlays; longest side `maxSize` (default 768). Turn it off with `injectEngineAgentTools({ screenshot: false })`. |

Every tool takes an optional `engine` input. With several scenes on one page (multi-viewport), each call of
`injectEngineAgentTools` adds a scene under its `label`; the most recently added one is the default. Set an explicit
`label` on pages with more than one scene, because the fallback (`engine-<instance>`) is only known to the page author.

The four names above are reserved for the engine. `AgentToolRegistry.register` throws if a game tool reuses one, so
pick a domain name (`list_saves`, `mission_status`, …) instead of a second `scene_inspect`.

## Your own tools

```ts
const registry = inject(AgentToolRegistry);
const remove = registry.register({
  name: 'list_saves',
  description: 'Lists saved games with id and name.',
  inputSchema: { type: 'object', properties: {} },
  annotations: { readOnlyHint: true },
  execute: async () => {
    const saves = await saveService.list();
    return { content: [{ type: 'text', text: JSON.stringify(saves) }], structuredContent: { saves } };
  },
});
```

The tool shape is the WebMCP `registerTool` shape, so tools already written for WebMCP move over unchanged. Mark
tools that delete or overwrite data with `annotations: { destructiveHint: true }`. Validate `input` inside `execute`.
A tool that throws, or an unknown name, comes back as a result with `isError: true` — through `call()` and through a
WebMCP runtime, which calls `execute` directly.

## How agents reach the tools

- **WebMCP.** When the page has `document.modelContext` or `navigator.modelContext` (native, or a polyfill such as
  `@mcp-b/webmcp-polyfill` plus a local relay that bridges it to stdio MCP), every tool is forwarded there and
  removed again through an `AbortSignal`. The app loads the polyfill and relay itself; this entry doesn't ship them.
- **In-page JavaScript.** In Angular dev mode the registry also sets `window.__triangularAgentTools`, so an agent
  driving a browser can run:

  ```js
  await window.__triangularAgentTools.call('scene_inspect', { detail: 'standard' })
  window.__triangularAgentTools.list()
  ```

Configure both with `provideAgentTools()`:

```ts
provideAgentTools({
  modelContext: true,       // false: never forward; or pass a runtime object
  exposeOnWindow: isDevMode(), // true, false, or a property name
});
```

Leave `exposeOnWindow` off in production builds unless you want any script on the page to call the tools.

## Without Angular components

`EngineAgentToolHost.add(target)` accepts any `EngineAgentTarget` (label, `inspect`, `telemetry`, `camera`, optional
`screenshot`) and returns a remove function; specs use it with plain three.js scenes.
