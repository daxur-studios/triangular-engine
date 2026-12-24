# Secondary entry points

Import optional features from their secondary entry point so applications only ship what they use.

| Import | Purpose | Required dependencies for this entry |
| --- | --- | --- |
| `triangular-engine` | Core Angular/Three.js scene graph, cameras, lights, geometry, materials, GLTF, services, portal UI, and renderer lifecycle. | Angular Common/Core/Forms/CDK, Portal Layout, `three`, `dexie`, `three-mesh-bvh`, `rxjs` |
| `triangular-engine/agent-tools` | One agent tool registry per page, forwarded to a WebMCP runtime or called in-page, plus read-only engine tools (`scene_inspect`, `engine_telemetry`, `camera_get`, `scene_screenshot`). See [agent-tools](../agent-tools/README.md). | Angular Core, `three`, core entry |
| `triangular-engine/cloud-volumes` | Procedural planet cloud shells, ground-shadow sampling and bounded 3D cloud volumes. See [cloud volumes](../cloud-volumes/README.md). | `three` |
| `triangular-engine/development-map` | Data-driven development view for example branches, plan readiness, scope history, Mermaid relationship cards and saved evidence. Host apps supply their own normalized model. See [development-map](../development-map/README.md). | Angular Common/Core; optional `@daxur-studios/mermaid-runtime` |
| `triangular-engine/scene-tree` | Opt-in Material Scene Tree inspection UI; provides its panel to core engine UI. | `@angular/material` |
| `triangular-engine/demo-kit` | Camera moves, preferred live views, occlusion checks, shot forecasts, bounds, trails and telemetry. See [demo-kit](../demo-kit/README.md). | Three.js |
| `triangular-engine/presence` | People, coded AI and model-driven AI as one kind of participant: points fixed to things, quick signals, natural AI cursor movement on flat or round ground, and a two-player link. Framework-free. See [presence](../presence/README.md). | — |
| `triangular-engine/presence/render` | Live 3D cursors, signal pins, the signal wheel and click-to-follow. | `three`, core entry |
| `triangular-engine/testing` | Standalone repeatable-test panel, versioned launch/result DTOs and application-neutral adapter executor. See [testing](../testing/README.md). | Angular Core/Common/Forms |
| `triangular-engine/rapier` | Rapier rigid bodies, colliders, joints, and physics components. | `@dimforge/rapier3d-compat` |
| `triangular-engine/jolt` | Jolt physics, rigid bodies, constraints, debug rendering, terrain/scatter adapters, and single-precision positions with a floating-origin helper. | `jolt-physics` |
| `triangular-engine/pmndrs` | Angular components for PMNDRS billboard and sparkles helpers. | `@pmndrs/vanilla` |
| `triangular-engine/postprocessing` | Declarative effect composer and post-processing effects. | `postprocessing` |
| `triangular-engine/water` | Plane, sphere, and cylinder water surfaces, LOD, quality/motion presets, underwater effects, and surface sampling. | `three` |
| `triangular-engine/water/jolt` | Water buoyancy integration with Jolt. | `jolt-physics` |
| `triangular-engine/water/postprocessing` | Water-specific post-processing effects. | `postprocessing` |
| `triangular-engine/terrain` | Domain-aware terrain fields, patch meshing, surface sampling, and streamed LOD selection. | — |
| `triangular-engine/terrain/core` | Framework-free terrain contracts, domains, patch meshing, material evaluation, and worker tile baking. Use this entry from web workers. | — |
| `triangular-engine/meshoptimizer` | Optional generic indexed-geometry simplification and Meshoptimizer readiness helpers. | `meshoptimizer` |
| `triangular-engine/image-compression` | Opt-in adapter for ScreenshotService and impostor image compression. | `browser-image-compression` |
| `triangular-engine/scatter` | Deterministic streamed placement (terrain quadtree cells or the planet shell lattice), density fields, instanced LOD rendering, billboard/wind materials, picking, and collider descriptors. | — |
| `triangular-engine/scatter/tsl` | TSL (`WebGPURenderer` node) twins of the scatter density field, so a surface material draws the same field the CPU places instances from. See [scatter/tsl](../scatter/tsl/README.md). | `three` |
| `triangular-engine/trail` | Ribbon trails, stamp decals, and surface-track geometry/materials. | — |
| `triangular-engine/spline` | Authoring-neutral open/closed curves, arc-length sampling, and nearest-point queries. Core geometry only so far. | — |
| `triangular-engine/life` | Fixed-step autonomous-agent movement, flocking behaviours, local influences, and obstacle queries. | — for `core`; optional adapters may add world dependencies |
| `triangular-engine/animals` | Framework-free deterministic animal flocks: fixed-step time, stable residency, terrain clearance, disturbance flee/recover, and presentation snapshots. | — |
| `triangular-engine/animals/terrain` | Shape-neutral animal surface adapter for infinite plane, planetary sphere, and inhabited inside-cylinder terrain domains. | `triangular-engine/terrain` |
| `triangular-engine/animals/water` | Fish-safe water volumes combining sampled water surfaces with terrain bottoms across plane, sphere, and inside-cylinder worlds. | `triangular-engine/water`, `three` |
| `triangular-engine/procedural` | Deterministic procedural flora (trees, bushes, foliage) and procedural craft parts (wings, landing legs, rocket engines) with functional sockets, colliders, mass, and articulation. | `three` |
| `triangular-engine/worldgen` | Framework-free Voronoi cell-graph planets, tectonics, ecology, climate, cell connectivity, and elevation samplers. | — |
| `triangular-engine/cache` | Framework-free persistent cache for generated data, including worker use. | — |
| `triangular-engine/worldgen/render` | Angular/Three.js 3D Globe ↔ 2.5D Map seamless GPU morphing, dynamic tracking, 2D canvas maps, borders, and tactical overlays (see [cell planets](../worldgen/render/README.md)). | `three` |
| `triangular-engine/worldgen/render/core` | Framework-free colour ramps, projections, world-size helpers, and worker lookup payloads. Use this entry from web workers. | — |
| `triangular-engine/lod-water` | Open water for `WebGPURenderer`: `<lodWater>` and `LodWater` on a plane, planet or habitat, from orbit to under the surface, with realistic and stylized looks, plus `Swell` wave heights for physics. See [open water](../lod-water/README.md). | — |
| `triangular-engine/atmosphere` | Planet atmosphere (Plan 049): profile format and validation, similarity scaling to any planet radius, Earth/Mars/none presets, a float64 CPU reference integrator, baked lookup tables, and a TSL sky/ground renderer for `WebGPURenderer` (`AtmosphereGpuModel`, `AtmosphereBackdrop`). Not yet wired into the cell-planet material. See [atmosphere](../atmosphere/README.md). | — |
| `triangular-engine/gpu-data-flow` | CPU/GPU/worker data transport (Plan 055): upload ring with a per-frame byte budget, readback ring with frame tags and measured latency, double-buffered storage buffers, device-limit capacity guards, a per-frame job scheduler and plain-data telemetry. Logic is framework-free behind a small device interface, with a thin WebGPU binding. See [GPU data flow](../gpu-data-flow/README.md). | — |
| `triangular-engine/crowd-navigation` | Worker-safe island navigation grid (Plan 086, `grid-layers`): Uint8 terrain-slope, structure, road and territory layers, a flag layer, a composed traversal cost, an exact Euclidean clearance field with villager/catapult/creature thresholds and windowed recompute after edits, a sector/portal graph per unit class (`NavSectorGraph`: 64-cell sectors, edge portals, an abstract A* path query returning a sector corridor, incremental `rebuildSectors`; Plan 086 `sectors-portals`), lazy per-sector flow fields cached by (goal, class) with sector versions and an LRU limit (`NavFlowCache`) and a typed-array crowd simulation with bilinear flow sampling and soft separation (`NavCrowd`; Plan 086 `sector-fields`), multi-source goal sets, a tunable road preference, one incremental edit API (`NavWorld`), displacement out of newly blocked cells and arrival spreading (Plan 086 `goals-edits`), plus a deterministic island heightfield generator. No Angular or three.js imports. See [Crowd navigation](../crowd-navigation/README.md). | — |
| `triangular-engine/lod-surface` | LOD terrain for games (Plan 059): `<planet>` (shares radius, sun, morph and a cell-planet world with its children through the root `PLANET_CONTEXT`), `<planetTerrain>` (cube-sphere) and `<flatTerrain>` (bounded square) draw a CPU-selected quadtree in one instanced draw call, WebGPU only, with telemetry on each component's `terrain` signal. `triangular-engine/lod-surface/core` is the framework-free, worker-safe part (domains, selector, mesh, analytic and baked height sources, `createBakeClient`). See [lod-surface](../lod-surface/README.md). | `three` |
| `triangular-engine/planet-material` | TSL cell-planet surface material for `WebGPURenderer` (Plan 050): `PlanetSurfaceMaterial` with sphere/flat morph, an ordered surface-layer stack, sun occluders, emissives and replaceable lighting and atmosphere stages, plus stock layers, ocean and line materials. Three-only (`three/webgpu`, `three/tsl`). See [planet material](../planet-material/README.md). | `three` |


## Provider configuration

Configure shared application defaults once:

```ts
import { provideTriangularEngine } from 'triangular-engine';

bootstrapApplication(AppComponent, {
  providers: [provideTriangularEngine({ showFPS: true })],
});
```

Override settings for a scene or page when needed:

```ts
providers: EngineService.provide({ showFPS: false, pixelRatio: 1 });
```

## Input actions

Use `EngineInputService` for gameplay-facing bindings instead of coupling gameplay to DOM events:

```ts
const input = inject(EngineInputService);
input.bind('moveForward', 'KeyW', 'ArrowUp');
input.actions$.subscribe(({ action, type }) => {
  if (action === 'moveForward' && type === 'pressed') startMoving();
});
```

The raw event streams remain available on `EngineService` for low-level integrations.

## Profiling

`engine-stats` reports FPS, CPU frame time, draw calls, triangles, renderer resource counts, material count, estimated geometry/texture memory, and optional physics/asset timings. GPU timing is shown when a renderer integration provides it; otherwise it is displayed as `n/a`. When expanded, it also includes a 60-second rolling FPS graph with synchronized camera motion indicators (`<telemetry-sparkline>`) and a **Copy for Agent** button for instant token-efficient performance summaries.

Physics and custom asset pipelines can publish their timings through:

```ts
engine.fpsController.recordPhysicsTime(milliseconds);
engine.fpsController.recordAssetLoadingTime(milliseconds);
```

Pages add their own state to the **Copy for Agent** report with `telemetry.register`. Each section is a name and a set of `key: value` pairs, and it is appended after the engine's block. The provider runs only when the report is copied, so it can read signals directly. Keep the returned function and call it when the component is destroyed:

```ts
const unregister = engine.fpsController.telemetry.register('planet', () => ({
  morph: morphProgress(),
  patches: stats().desired,
}));
// in DestroyRef.onDestroy:
unregister();
```

Values may be strings, numbers, booleans or `null`; `undefined` entries are omitted.

A `<terrainSurface>` needs no provider code: set `telemetrySection` to a name and it publishes its own LOD and draw counts under that name. Leave it unset, the default, and it adds nothing to the report.

Sections are also captured when a frame drop is detected. The report then shows them under `drop_event` as `at drop:`, so the queue and residency from the dropped second are kept even if the report is copied later.

### Standalone Sparkline

`<telemetry-sparkline>` is also available standalone for custom HUDs and debug overlays:

```html
<telemetry-sparkline
  [values]="engineService.fpsController.fpsHistory()"
  [motionTags]="engineService.fpsController.cameraHistory()"
  [width]="180"
  [height]="36"
/>
```

