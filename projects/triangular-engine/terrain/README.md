# triangular-engine/terrain

Domain-aware terrain sampling, patch generation, LOD streaming, and reusable
plane/sphere terrain primitives.

Import terrain APIs from `triangular-engine/terrain`; do not reach into the
package's internal folders.

## Local 3D ground

For curved tiles covering a whole body see [editable globe tiles](../lod-surface/README.md#editable-globe-tiles).
`editedTerrainField(sample, edits)` from `triangular-engine/terrain/core` evaluates the
same ordered cuts and fills independently of meshing. Keep all arguments in one
coordinate frame. Apply each edit once, either in the field or in the mesher.

Use a bounded volume where several surfaces share a horizontal position. One indexed
mesh describes the outside, tunnel floor, walls and ceiling. Generate it in the
simulation's axes. The sample function receives offsets from the anchor in metres
and returns a negative distance inside rock and positive distance in air.

```ts
import { generateTerrainVolumeMesh } from 'triangular-engine/terrain/core';
import { createTerrainVolumeGeometry } from 'triangular-engine/terrain';
import { Mesh, MeshStandardMaterial } from 'three';

const site = generateTerrainVolumeMesh({
  anchorM: [0, 0, 0], minM: [-18, -2, -7], maxM: [18, 10, 7], cells: [72, 24, 28],
}, (x, y, z) => y - Math.max(0, Math.min(7.5, 12 - 1.4 * Math.abs(x), 15 - 2.5 * Math.abs(z))), [
  { mode: 'cut', fromM: [-12, 2.75, 0], toM: [12, 2.75, 0], radiusM: 3 },
]);
const rock = new Mesh(createTerrainVolumeGeometry(site), new MeshStandardMaterial());
```

- **Placement.** On a flat map the anchor is a world point. On a planet it is
  relative to the body centre. Add the centre and subtract the render origin in
  double precision before positioning the mesh. The example assumes local up is
  +Y. For other locations evaluate the field and strokes in simulation axes.
  Keep ordinary ground outside the box. Use [LodTerrainBody.setVolume](../lod-surface/README.md#editable-ground)
  or mask its surface inside the box yourself so it cannot cover the tunnel.
- **Editing.** Append a capsule stroke with mode `'cut'` or `'fill'`. Equal endpoints
  give a sphere. Save the ordered strokes, bounds, resolution and base field recipe.
  Recreate the field in a worker, then rebuild and transfer the two typed arrays.
  Keep the last valid revision until the replacement is ready. Discard stale jobs.
- **Collision.** With ordinary ground set, pass the result directly to a Ribcage
  World via `world.prepareTerrainMesh(site)`. Preparation is synchronous. Between
  steps call `world.activateTerrainMesh(ticket)` and only on success swap the
  geometry and dispose the old one. Keep the arrays immutable. Use Three.js
  raycasting for picking walls or ceilings. Save the activation tick for replay.
- **Limits.** One local box with at most 16,384 triangles and 2²¹ padded samples
  (add three to each cell count before multiplying). Resolution controls
  rounding. Thin walls and narrow openings can disappear. Leave clearance at
  the bounds, match adjacent sample grids and check passage widths after meshing.
  Empty output leaves a void. Edits rebuild the box. Streaming, support loss and
  volume materials belong to the host.

## Camera-following terrain

`TerrainSurfaceComponent` is the default Angular integration. Give it a field,
a hierarchical domain, and the level-zero roots; it automatically selects,
queues, generates, and retires patches as the active engine camera moves.

```html
<terrainSurface
  [field]="field"
  [domain]="domain"
  [roots]="roots"
/>
```

The defaults provide camera-following LOD, bounded per-frame generation, parent
fallback during asynchronous replacement, and a standard Three.js terrain material.
Visual seam skirts are opt-in rather than enabled by default. Override
`lodPosition` to follow a character or vehicle instead of the camera. The
`maxLod`, `maxPatches`, `refinementDistance`, `resolution`, `generationBudget`, `skirtDepth`,
`lodHysteresis`, `getKey`, `getLevel`, `createMaterial`, `createColors`,
`colorRevision`, `selectionRevision`, and `freezeLod`
inputs customize the policy and rendering without replacing the streaming
loop. `lodHysteresis` defaults to `0.15`, preventing an already-refined branch
from repeatedly flipping at its distance boundary.

For a custom `patchSelector` whose settings change behind a stable function
reference, change `selectionRevision` (a number or string) to rerun selection
with a stationary camera. It preserves unchanged resident meshes; use
`colorRevision` when geometry or colours need rebuilding. Custom selectors also
rerun when the camera's world transform or projection matrix changes. Call
Three.js `updateProjectionMatrix()` after changing FOV, zoom, or aspect ratio.
While `freezeLod` is enabled, selection changes are deferred until unfreezing.

Set `batching` to combine resident patches that use the same material into a
Three.js `BatchedMesh`. Patch generation and replacement remain independent,
while the renderer can submit the batch as one draw instead of one draw per
patch. Keep it disabled when a consumer needs separate per-patch materials or
uses skirt geometry.

Sphere selectors accept `maxPatches` as a hard leaf budget. They refine the
highest-error visible patches first and stop when the budget is reached, so a
close camera cannot create an unbounded queue. Neighbour balancing consumes
budget as needed to preserve compatible cube-face seams.

For rectangular hierarchical domains, mixed LOD cuts automatically detect
coarse edges beside finer selected neighbours. Those coarse patches are sampled
at the finest required spacing before an optional mesh simplifier runs. Each
edge is then conformed to its own neighbour spacing: a refined edge retains the
matching fine samples, while the other edges follow their ordinary neighbour's
piecewise boundary. Transition data is exposed through `baseResolution`,
`edgeRefinementMask`, `edgeRefinementLevel`, `edgeRefinementLevels`, and
`edgeRefinementSegments` in the mesh-generation request. This keeps every
shared surface aligned without skirts or seam draw calls.

Wrapped domains can implement the optional `getPatchNeighbor` method to provide
topology-aware seam checks. `SphereTerrainDomain` uses this for cube-face
boundaries, avoiding false matches between unrelated faces that share the same
rectangular UV bounds.

Mesh generation is synchronous by default because arbitrary JavaScript field
and domain instances cannot be cloned into a Web Worker. Set `meshGenerator`
to an async worker-backed function to offload sampling and typed-array
construction. The component continues to handle selection, cancellation,
patch retention, Three.js geometry creation, and GPU upload.

> **Worker caveat**: an Angular app's worker entry that imports this entry point must start with
> `import '@angular/compiler';`, or its unlinked partial declarations throw at load and silently
> yield no patches. See the [Web Worker note](../docs/troubleshooting.md) in troubleshooting.

Framework-free consumers can continue composing
`selectAdaptiveTerrainPatches`, `TerrainGenerationQueue`, and
`generateTerrainPatchMesh` directly.

## Shared material sampling

### Experimental streamed colour tiles (WebGL2)

`selectTerrainMaterialTiles`, `TerrainMaterialTileStream`,
`TerrainMaterialTileGpu`, and `enableStreamedTerrainMaterial` separate colour
detail from geometry. The selector takes a projected-size/visibility callback
and returns unit-square quadtree addresses including ancestors. The stream
accepts an async tile provider (such as a dedicated worker), deduplicates requests,
keeps root fallback, discards stale results, and evicts unused pages by LRU.
Call `invalidate()` only when the world or material recipe changes, not when
the camera moves or a geometry job finishes. Call `dispose()` on both runtime
and GPU storage when leaving the scene.

`TerrainMaterialTileRuntime` owns the stream and GPU lifecycle together. Give it
an async `request(address)` callback backed by the game's worker, then call
`update(addresses)` as the camera changes. It exposes the GPU uniforms/storage,
bounded stream counters, `invalidate()` for world/style changes, and
`setEnabled()` for display modes. Game code still owns the camera-to-address
measurement and the worker's world-specific sampler.

For `LatLonTerrainDomain` cell planets, `selectCellPlanetMaterialTiles` from
`triangular-engine/worldgen/render` provides the shared camera/frustum,
globe-horizon and morph-aware texture LOD measurement used by the demo. It
accepts the planet's resident centre-elevation lookup and remains independent
of the geometry patch cut. Keep this view selector on the main thread; worker
entry files still use only the framework-free `terrain/core` APIs above.

**Worker import boundary:** worker entry files must import tile contracts and
`bakeTerrainMaterialTile` from `triangular-engine/terrain/core`. That secondary
entry is framework-free; do not import `triangular-engine/terrain`,
`triangular-engine/worldgen/render`, or the root `triangular-engine` from a
worker. Angular CLI does not run the Angular linker when bundling workers, so a
packed library import from those entries can fail at worker startup even while
the application's main bundle works. Keep the worker file and its
world-specific request handler in the consuming app, and transfer the baked
typed arrays back to `TerrainMaterialTileRuntime`.

The current GPU adapter is intentionally bounded: 128 resident pages, 128×128
interiors with two sampled gutter texels, levels 0–10, a sparse two-level lookup,
and one colour sample per fragment. Bake linear RGBA8 with `mipLevels: 0` and
use globally consistent sample coordinates for gutters. It uses public
`DataArrayTexture.addLayerUpdate()` uploads, preserving shared-material batching.
Use `gpu.setSelection(addresses, stream.resident)` on view changes, then
`stream.update(addresses)`; the stream's `publish` callback calls `gpu.publish`.
The shader expects global unit-square `uv`, not patch-local coordinates.

This remains experimental: level-zero bilinear sampling removes shared-atlas
filtering discontinuities, but filtered minification and smooth cross-LOD
transitions are not yet implemented. The demo's material detail slider controls
screen-space pixels per texel, not a global image size. Texture selection still
runs with **Freeze LOD** enabled; **texture tile boundaries / levels** shows its
independent subdivisions. The demo supplies conservative morph-aware bounds;
other domains must supply their own projected-size/visibility callback.

Tile storage is about 10.52 MiB each on CPU and GPU, excluding the provider's
world data, one pending payload, and driver overhead. A completed tile is about
68 KiB plus changed mapping pages. Browser shader/performance acceptance and
the remaining M3 work are tracked in
`040 — Streamed terrain material tiles`.

`evaluateTerrainMaterial` provides a renderer-independent first-pass material
sample from elevation, slope, climate, ridge, river, and wetness signals. It
returns normalized weights for water, sand, grass, rock, and snow, plus feature
masks, including `arid01`, that can later be baked into streamed material tiles
or evaluated in a shader. The contract is independent of mesh topology, so it
can be used by planar chunks and cube-sphere patches at different geometry LODs.

Adapters may also provide explicit `snowIce01` and `arid01` signals for
discrete worldgen results such as ice caps, glaciers, deserts, and steppes.
Those signals let a material remain visually faithful when elevation alone
does not explain the biome.

Use the returned weights as semantic data rather than treating them as final
colours. A renderer may blend authored detail textures, procedural detail, or a
stylized palette from the same sample. `packTerrainMaterialWeights` provides a
stable order for vertex attributes and GPU tile formats.

`terrainMaterialColorRgb` converts a sample into the shared stylized water, sand,
grass, rock and snow palette. `sampleTerrainMacroVariation` and
`applyTerrainMacroVariation` provide deterministic world-space colour breakup
that can be evaluated by a planar or spherical adapter. The current 2.5D clipmap
also exposes the equivalent shader-side `setMacroVariation` controls. These APIs
do not depend on mesh topology, UV layout or a demo page.

## Clipmap scene handle

The clipmap terrain scene also accepts a bounded `heightSource` and exposes
`setHeightSource(source)` on its returned handle. Consumers can rebuild a
worldgen bake, for example after changing seed or cell count, and replace the
GPU source without rebuilding the clipmap meshes.
The handle also exposes `setMacroVariation(enabled, strength, scaleM)` for a
world-space, low-frequency material breakup layer. This affects appearance
without changing terrain geometry or semantic material coverage, so it remains
stable while clipmap levels change.
The handle also exposes `setVisible(enabled)` so a consumer can temporarily hide
the clipmap while inspecting an alternate runtime surface. This is useful for
experiments such as CPU mesh simplification, but simplified geometry is not a
replacement for the clipmap's crack-free LOD lattice.

Generic Meshoptimizer helpers are available separately from
`triangular-engine/meshoptimizer`. That entry point is optional and does not
become part of the base terrain bundle; install the `meshoptimizer` peer only
when an application opts into those helpers.

For spheres, cylinders and planes use `<terrainSurface>` with the matching domain.
For planets built from worldgen cells use `triangular-engine/lod-surface`.
