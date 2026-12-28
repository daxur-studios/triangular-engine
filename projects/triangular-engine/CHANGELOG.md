# Changelog

- The stock launch pad and runway move 100 m south on the same coast. The corrected shoreline and water samples follow the current terrain. Existing saved placements are unchanged.
- Stationary orbital views refresh bent terrain in batches. While bounds are incomplete the selector draws all selected leaves, then restores frustum culling.

- The Angular 22 build now declares Angular 22, Portal Layout 0.1 and optional Mermaid Runtime 0.3 peers. Applications still on Angular 20 or 21 need an older compatible build.
- Manual WebGPU steps now redraw frame-cached scene passes and advance shader time even when browser animation callbacks are paused.

- Experimental [mixed-resolution globe](lod-surface/README.md#mixed-resolution-globe) adds `createPlanetVolumeStream` and `rebasePlanetVolume` to `triangular-engine/lod-surface/core` for worker generation and local triangle sharing.

- Experimental [editable globe tiles](lod-surface/README.md#editable-globe-tiles) add `generatePlanetVolumeTile` and `planetVolumeEditTiles` to `triangular-engine/lod-surface/core`. Terrain geometry accepts field normals. `editedTerrainField` in `triangular-engine/terrain/core` replays ordered strokes on a shared field.

- `LodTerrainBody.setVolume` in `triangular-engine/lod-surface/core` draws a local 3D replacement and masks the ordinary surface on flat maps and globes. See [editable ground](lod-surface/README.md#editable-ground).

- **Breaking: `triangular-engine/animals` (with `/terrain` and `/water`), `triangular-engine/life` and `triangular-engine/navigation` removed**, with no replacement. These old flock, life and pathfinding libraries had no live consumer; use `triangular-engine/crowd-navigation` for island navigation. The animal labs, `life-lab` and `navigation-lab` demo pages are gone; `flora-affordance-lab` now marks perch sockets directly without the animal library.

- `triangular-engine/terrain/core` adds `generateTerrainVolumeMesh` for local caves, overhangs and ordered cut/fill edits. `createTerrainVolumeGeometry` in `triangular-engine/terrain` wraps the same triangles for Three.js. See [local 3D ground](terrain/README.md#local-3d-ground).

- `triangular-engine/lod-surface/core` adds `CellLandform` and `cellLandformSculpt` for optional volcanoes, canyons and ridges on selected Voronoi cells before drainage and grading.

- **Breaking: `triangular-engine/jolt` and `triangular-engine/water/jolt` removed**, with their `jolt-physics` peer dependency, the `ng add` `--physics=jolt` setup, and the Jolt-driven demo labs (`jolt-perf`, `soft-body-lab`, `water-buoyancy-poc`, `scatter-physics-lab`, `planet-physics-lab`, `vehicle-trail-lab`). The standalone `trail-lab` demo was also removed at the owner's request. Jolt controls are also gone from `terrain-lab`, `parts-lab`, `structures-lab` and `flora-scatter-lab`; their non-physics demos remain. Physics integration is provided by the separate `@daxur-studios/ribcage` library.
- **Breaking: `triangular-engine/trail` removed**, with no replacement. The ribbon and stamp-decal helpers had no engine or demo consumer after the trail labs were removed.
- **Breaking: `triangular-engine/rapier` removed**, with its `@dimforge/rapier3d-compat` peer dependency. No app used it, and physics is moving to the ribcage library. Existing Rapier code has to use Rapier directly or move to the ribcage library.
- `triangular-engine/lod-water` adds open water for flat worlds, planets and the inside of habitats, from orbit to under the surface, with realistic and stylized looks. Use `<lodWater>` or `LodWater`. `heightAt` gives physics the same waves. It needs `WebGPURenderer`. See [open water](lod-water/README.md).
- `LodWater` joins rivers, lakes and floods to the open sea with `addFlow`, fed by your own grid simulation. `sample` gives height, depth and current, `splash` throws up drops, and a cylinder can have a `lengthM`. See [rivers, lakes and floods](lod-water/README.md#rivers-lakes-and-floods).
- `LodWater` breaks waves on beaches with `setShore`, leaving foam and wet sand. `addDry` keeps the sea out of boats and tunnels, and `disturb` draws wakes. `prepareShore` works a shore out a few milliseconds per frame, for a square that follows the viewer. See [beaches](lod-water/README.md#beaches).
- `triangular-engine/worldgen` adds seeded Moon geology with basins, lava plains, craters, channels, faults and rays that cross map cells. Use `buildPlanetGeology`, or pass `geology` to `buildCellPlanetWorld`. It is opt-in and the existing `moon` profile is unchanged. The cell-planet render pipeline does not draw geology worlds yet. See [body geology](worldgen/README.md#body-geology).
- `triangular-engine/presence` and `triangular-engine/presence/render` add live cursors, quick signals and click-to-follow for people and AI partners, on flat ground and round planets. See [presence](presence/README.md).

- `NeutralLook` draws any scene in matte grey, without lines, glow or sky, as a layout pass for video-to-video tools. Colour and grey frames can come from the same frozen instant. See [grey layout pass](docs/offline-export.md#grey-layout-pass).

- `triangular-engine/demo-kit` adds `DemoCameraFrame` for local-up orbits, follow offsets, sight lines and glides. DemoKit can follow a live surface frame and reports screen up with camera views. See [following curved ground](demo-kit/README.md#following-curved-ground).

- **Breaking: CDLOD terrain removed.** `triangular-engine/terrain` no longer exports `CdlodPlanetComponent`, `CdlodPlaneComponent`, `CdlodCylinderComponent`, the v3 variant or their telemetry and quality types, and `triangular-engine/celestial` no longer exports the CDLOD quadtrees, meshers, materials and worker protocol. It was an old approach that was never finished and had the highest draw-call count of the planet renderers tried. Use `triangular-engine/lod-surface` with `planet-material` for planets, or `<terrainSurface>` for a streamed sphere, plane or cylinder. `createPlaneSurfaceSampler` and `createCylinderSurfaceSampler` stay in `celestial`.

- **Breaking: procedural cities removed** from `triangular-engine/procedural`. The city and road generator was an early draft that no app used. There is no replacement.

- `triangular-engine/lod-surface/core` exposes `LodSurfaceMesh.poleFanDirection` so custom pole colours can follow geography through globe-to-map projection changes.

- `triangular-engine/atmosphere` adds `WorldAtmosphere` and `HabitatAirVolume` for clipped cylindrical air, cached solar transmission, adjustable scattering, local skies and optional moving daylight on a sphere, the inside of a cylinder or a plane. Original geographic addresses keep dawn and dusk aligned while an application unfolds the mesh.

- `triangular-engine/lod-surface` now warms same-frame terrain meshes together. Land and water can compile in parallel within one renderer call and appear together.

- `triangular-engine/testing` adds an opt-in compact `tri-test-runner` with a pinned `defaultTest`, passive selection links, live progress, cancellation, replay and an opted-in development catalog. Launch URL builders accept optional autostart and recording choices. The expanded layout stays the default.

- `triangular-engine/spline` evaluates centripetal Catmull-Rom strokes with tension and reflected open endpoints. Distance sampling now detects symmetric S bends in cubic curves.

- Browser checks can pass a pending quiet CPU request even after 30 minutes. Active measurements remain exclusive.
- Standalone browser tests let ready work pass a quiet GPU probe regardless of ticket age. `--queue-wait-min` defaults to 120 minutes and is independent of the GPU and display waits. Receipts include the wait breakdown and record expired waits before launch.
- `triangular-engine/testing` and the launcher now correlate unattended batches by job, save exact receipts, preserve selected reruns and support `--require functional|performance|auto`. Update the page library and CLI together. Unattended visible runs require expiring away permission. Clean waits default to two minutes and yield the queue between probes. Explicit requirements reject positive `checksWouldFail (checks)` survey counts. Lightweight noisy headless checks can consume an existing shared GPU ticket via `--queue-ticket-env`.
- The results page and JSON summaries use compatible per-metric history. Untagged `runLoad` is now `unknown`. Legacy rows remain available manually. Baseline exports reject noisy browser runs and record metric sources and units. GPU mismatches skip the reference.

- Sphere terrain accepts one optional `[grade]` for a tangent-plane pad with a smooth shoulder. Rendering and `groundAt` apply it after terrain detail.

- `triangular-engine/lod-surface/core` adds opt-in `shapeEarthTerrain` for shared relief, drainage and final base grading.

- `triangular-engine/cloud-volumes` adds optional distance and grazing-angle fades for combining local and horizon volumes with the planet shell.

- `triangular-engine/demo-kit` adds `DemoFollowCamera` for ordered live views, limited elevation, brief obstruction tolerance and automatic return.
- `triangular-engine/demo-kit` adds `chooseDemoShot` for per-subject forecasts and composition preferences.
- `triangular-engine/demo-kit` adds `DemoSightLines` and `chooseDemoAngle` for sampled occlusion and stable camera selection.
- `triangular-engine/demo-kit` adds `interpolateDemoCameraPose` and `projectDemoBoundsPx`. The default focus box now has a sharp border and solid name tag.

- `triangular-engine/cloud-volumes` adds optional `layered` shading to the planet cloud shell and Angular component. Nearby clouds gain parallax and warmer dusk lighting.

- `triangular-engine/procedural`: fused BREP cats accept shape-specific leg and tail attachment points for their animation rig.

- `triangular-engine/agent-tools`: new entry that lets AI agents inspect a running scene (Plan 092, phase `registry-read-tools`). `AgentToolRegistry` holds one set of tools per page, forwards each to a WebMCP runtime (`document.modelContext` / `navigator.modelContext`) when present, and in dev mode exposes `window.__triangularAgentTools` with `list()` and `call(name, input)`; configure with `provideAgentTools()`. `injectEngineAgentTools()` adds the calling component's `EngineService` to four read-only tools: `scene_inspect` (bounded `inspectScene()` JSON), `engine_telemetry`, `camera_get` and `scene_screenshot` (an MCP image block). Several scenes share the tools and are picked with the `engine` input. Games register their own tools on the same registry with the WebMCP tool shape.

- `triangular-engine/procedural`: new `CapsuleCatLegMesh` turns a baked leg — a leg tube fused to a paw ball and filleted at the join — into a three-bone `SkinnedMesh` (hip, knee, ankle). Skin weights come from the rest geometry, not painted: a smooth ramp down the leg that splits at the knee and hands the paw to the ankle bone, so a rigid bake still bends and the modelled bevel survives. `pose(hip, knee, ankle, pawPitch)` puts the chain on the gait's joints and pitches the paw about X. `capsuleCatLegSkinWeights` is exported for tests. The Concept Fit builder accepts an optional `legFactory` to drive such a leg instead of the rubber-hose tube.
- `triangular-engine/procedural`: `CapsuleCatTailMesh` accepts an optional `tipRadiusRatio` for a thicker rounded tail.
- `triangular-engine/procedural`: `CapsuleCatActor` accepts the optional `closedSmileStyle` for a shallow paired-curve smile with the existing expression rig.

- `triangular-engine/cache`: expose the persistent cache through a worker-safe entry; planet graph caching no longer pulls Angular into terrain bake workers.

- `triangular-engine/atmosphere`, `planet-material`: finite foreground-atmosphere haze for opaque planet surfaces, including a moon seen through another planet's limb. `foregroundPerspective()` composes after the body's own haze through the new ordered atmosphere overlays. It marches per fragment and currently assumes a spherical atmosphere and an unscaled planet root.

- `triangular-engine/cloud-volumes`: `PlanetCloudShell.coverageAt` samples the visible shell's procedural coverage as a TSL node. `groundShadowAt` samples the sun ray's crossing of that shell for use as a direct-light shadow; use the terrain's `radialDirection`, and note that terrain elevation and map morph are approximations. See the cloud-volumes README.

- `triangular-engine/characters`, `triangular-engine/procedural`: Plan 088, phase `model-probes`, adds capsule face probes, a camera projection and a flat ID-colour render.
  - **Face probes:** new `computeCapsuleFaceProbes` and its parts return the capsule face's geometry in the torso frame: eye whites and pupils as ellipsoids, head axis and radius, mouth centre and corners, brows and nose. `buildCapsuleFaceRig` now builds from them; its placement is unchanged.
  - **Projection:** new framework-free pinhole projection (`CharacterPinholeCamera`, `projectCharacterPoint`, `projectCharacterEllipsoid`, `characterProjectedEllipseDistance`, contour, occlusion and transform helpers).
  - **ID-colour render:** new `CapsuleCharacterActor.setIdColourMode` and `idColourModeEnabled` draw the actor in one flat colour per part, decoded with `decodeCapsuleIdPixel` (`CAPSULE_ID_COLOURS`, `CapsuleIdColourSwap`, `tagCapsulePart`, `resolveCapsulePart`). The body's ID shader shares the shaded body's mouth outline through the new `CAPSULE_MOUTH_SDF_GLSL`.
  - **Verification:** a headless spec checks the projected probes against the ID render. At 640×360 they agree within 0.56 px in front, three-quarter and profile views.
  - **Demo:** the character studio gains a Render mode control (shaded / ID colours).

- `triangular-engine/crowd-navigation`: multi-source goals, one edit API, displacement and arrival spreading (Plan 086, phase `goals-edits`). New `NavGoalSet` (several source cells; every cell leads to its nearest source by path cost; adding or removing a source invalidates only the dependent sector fields), `NavFlowCache.fieldForGoals`, `NavSectorGraph.findAbstractPathToAny`, `NavCrowd.addGoalSet`, `retargetAgent` and `arrivedCell` (which source an agent reached). `NavGrid.setRoadMinFactor` makes the road preference tunable. New `NavWorld` with `placeBuilding`, `removeBuilding`, `placeGate`, `setGateOpen`, `paintRoad`, `paintRoadLine`, `editTerrain`, `updateTerrain` and `setRoadPreference`, each updating a local window, rebuilding the touched sectors and returning a `NavEditResult` with the dirty sectors. `NavCrowd` moves agents out of newly blocked cells to the nearest passable cell (`displaceRadius`, `stats.displaced`, `stats.stranded`) and lets arrived agents settle by separation instead of stacking. `NavFlowField` is now built from a goal set (`goalX`, `goalY` and `goalCell` stay as getters for the primary source). The demo page `/crowd-navigation-grid` gains a place/remove-building click mode, the gate toggle through `NavWorld`, a nearest-of-four-storehouses preset and invalidation counters in the HUD.

- `triangular-engine/crowd-navigation`: lazy flow fields and a crowd simulation (Plan 086, phase `sector-fields`). `NavFlowCache` builds flow fields per (goal cell, unit class) only in the sectors of the abstract corridor, goal end first: a multi-source Dijkstra over the composed cost per sector, seeded from the whole shared edge of the downstream sector so agents do not funnel to one portal, with a quantised direction per cell. Fields carry the sector versions they were built from; `sync()` drops stale ones (and the ones seeded from them) and `ensure(field, x, y, maxBuilds)` rebuilds them lazily; an LRU limit (`maxSectorFields`) bounds memory; `stats` and `recentBuilds` record build times per sector. `NavFlowField.sample` blends the four neighbouring cell directions bilinearly. `NavCrowd` is a typed-array agent store with a deterministic fixed-step simulation: bilinear flow sampling, soft separation from a counting-sort spatial hash, wall sliding that never ends in a blocked cell, an arrival radius, seeded spawning and `retarget`. New exports: `NavFlowCache`, `NavFlowField`, `NavSectorField`, `NavFlowDirection`, `NavFlowStats`, `NavFlowBuildRecord`, `NavFlowCacheOptions`, `NavFlowEnsureResult`, `NavCrowd`, `NavCrowdOptions`, `NavCrowdStats` and `NavAgentState`. Still no Angular or three.js imports. The demo page `/crowd-navigation-grid` gains a Crowd panel (1,000 villagers, goal presets, double-click to set a goal, flow arrows, HUD).
- `triangular-engine/crowd-navigation`: sectors and portals (Plan 086, phase `sectors-portals`). `NavSectorGraph.build(grid, { sectorSize })` cuts the grid into 64-cell sectors (default; partial edge sectors work) and builds, per unit class, edge portals (one per maximal run of cell pairs passable for the class, so a 2-cell gap is a villager portal only) and intra-sector links over the composed `cost`. `findAbstractPath(startX, startY, goalX, goalY, unitClass)` runs A* on the portal graph and returns `{ found, cost, sectors, portals }` with the sector corridor; connected components reject unreachable goals quickly. `rebuildSectors(dirtyRect)` rebuilds only touched sectors (and neighbours whose shared portals changed), bumps `versions`, and equals a full build. Also exports `NavPortal`, `NavPortalLink`, `NavAbstractPath`, `NavAbstractFailure`, `NavSectorOptions` and `NAV_UNIT_CLASSES`. On the 2,048 x 2,048 island a build takes about 4 s and an abstract query about 2 ms in headless Chrome. The demo page `/crowd-navigation-grid` gains a Sectors overlay, a unit-class selector and a corridor between two fixed points.
- `triangular-engine/crowd-navigation`: new worker-safe entry point for island crowd navigation (Plan 086, phase `grid-layers`). `NavGrid.fromHeightfield` builds Uint8 layers from a heightfield: slope cost (`terrain`; water and too-steep cells are 255), `structure`, `road` (cost factor 1 down to 0.4), `territory` (owner id, per-faction cost through `traversalCost`), a `flags` layer (`NavFlag`: BLOCKED, WATER, STEEP, STRUCTURE, ROAD, GATE, TERRITORY), a composed `cost` layer (255 = impassable) and a `clearance` field (exact Euclidean distance to the nearest blocked cell, capped at `maxClearance`). Unit classes are clearance thresholds (`NAV_CLEARANCE_THRESHOLDS`: villager 1, catapult 3, creature 8) used by `isPassable`. Edits (`stampStructure`, `clearStructure`, `stampGate`, `setGateOpen`, `paintRoad`, `paintRoadLine`, `paintTerritory`, `updateTerrain`) refresh only the touched cells and recompute clearance in a window grown by `maxClearance`, which equals a full recompute. `generateIslandHeightfield` makes a deterministic seeded island for tests and demos. No Angular or three.js imports. A full 2,048 x 2,048 build takes about 0.26 s in headless Chrome. `triangular-engine/navigation` is unchanged. Demo: `/crowd-navigation-grid`.

- `triangular-engine/testing`: recorded clips can carry frame numbers (Plan 083, `aev-frame-map`). New `drawFrameBurnIn` burns a readable `shot · f0096` label and a machine-readable frame-number strip into each copied frame (`frameBurnInLayout`, `readFrameBurnIn` read it back). New `createTestFrameLog` writes a per-frame sidecar (frame number, clip time, optional engine frame time, camera position and target, short host state). `TestRecordingArtifact.frames` sends it through the bounded upload; the receiver validates it and stores `<case>-r<rep>-0.frames.json` beside the clip, and the saved reference carries only `frames` (row count) and `sidecar` (file name). A sidecar that fails a check or its limit is dropped with a visible limitation and the clip is kept. Recording stays diagnostic.

- `triangular-engine/lod-surface`: fixes terrain vanishing at the end of the globe-to-map morph (morph near 1) and the morphed surface drawing about twice the leaves it needs. The mesh frame no longer anchors the lattice on the projection pole (an orbit camera over the map unbends to the pole there, which collapsed every vertex onto one meridian), and a camera exactly over a pole gets a fixed longitude, so its vertices take the pole path. The stretch metric also caps the cells of a leaf at `STRIP_ASPECT_LIMIT` = 32 times the shorter of its shortest morphed edge and its own size on the sphere, and counts a pole leaf's pole edge at the width of a fan ray: leaves around a pole of the projection (which map to the same tens of kilometres at every level) no longer split to the deepest level. At the orbit pose at a 1308 px viewport, morph 1, the selection drops from 3,079 drawn leaves (cap hit, deepest level 20) to 2,122 (no cap hit, deepest level at most 12).

- `triangular-engine/lod-surface`: fixes a surface that stayed fixed to the camera after a rebuild when it was drawn with a material you supply (`<flatTerrain [material]>`, `<planetTerrain [material]>`). A setting change that remakes the surface (a quality tier changing `leafCap`, say) builds a new surface on the same material object, and the renderer, which only rebuilds its cached shader key when the material's `version` changes, kept drawing with the old build, whose per-frame camera uniforms nothing updated any more: the surface then turned and moved with the camera, with blocks of it missing. `createLodSurfaceMesh` now sets `material.needsUpdate = true` on a supplied material after wiring it, so each new surface compiles. Terrain drawn with the built-in material was not affected. No API change.

- `triangular-engine/atmosphere`: the unbent sky shell now dissolves earlier as the planet unrolls (new exported helper `skyShellFade`): seen from above the air it is gone by morph 0.32 instead of 0.8, so no ghost globe hangs behind the bending map. Close to the ground the sky still stays. The sky is still a sphere's; it is not bent.

- `triangular-engine/lod-surface`: fixes terrain blinking out while the morph moves. A selector node whose geometry hook has not measured it again yet (the amortised refresh after a morph step) is no longer frustum-culled on its old bounds, and `StretchMetric.placeCamera` returns the scene position for a camera the unbend cannot invert (past the map's edge), so the selector's frustum starts where the camera is. No API change.

- `triangular-engine/planet-material`: new `slopeSuitabilityLayer` colours terrain by physical grade against a live maximum-slope threshold. It uses the unmorphed `terrainNormal` and radial up in TSL, adds no vertex attributes, and exposes uniform controls for visibility, threshold, transition, opacity and colours. This is a visual estimate; route planning and physics are unchanged.

- `triangular-engine/lod-surface`: `LodTerrainBody.setWireframe` (and the surface's) no longer flags the material for recompile when the wireframe value is unchanged. `<planet-terrain>` calls it on every update, so with a moving sun or body each terrain material had its shader cache key rebuilt every frame (about 8 ms per body in a four-body scene, measured in a consumer app with the clock running). No API change.

- `triangular-engine/lod-surface`: `SelectorSettings` gains `cameraSlack` and `frustumSlackPx` (both off by default), and `LodTerrainBody` turns them on (0.5 % of the camera's height above the surface, 2 px of frustum turn). A body whose camera has moved less than that since its last selection keeps its tree instead of rebuilding it, so a distant moon or planet no longer reselects every frame while the clock runs. Near the ground the allowance is centimetres, so close-up selection is unchanged. A leaf at the very screen edge can be drawn or dropped up to 2 px of turn late.
- `triangular-engine/lod-surface`: `<planetTerrain>` and `<flatTerrain>` no longer rebuild their whole LOD tree whenever an unrelated input changes. The components bundle the sun direction and position with the terrain settings, so a planet that moves or turns every frame re-ran `LodTerrainBody.configure`, which remakes the selector and discards the tree: on a 4095-leaf terrain that was about 1300 splits and 11 ms of selection per frame. `configure` is now called only when the settings differ field for field. `LodTerrainBody.configure` itself is unchanged and still always remakes the selector.

- `triangular-engine/lod-surface`: a node cover hook for the selector (Plan 080, w2), so a surface that something else completely hides stops taking leaf budget (water under land). New `NodeCoverHook` (`covered(node, selector)`), `LodSelector.setCoverHook`, `LodSelector.cover`, `LodSelector.invalidateCover` and `LodTerrainBody.setCoverHook` / `invalidateCover` (kept across `configure`). A covered leaf is never drawn and asks for no split (the 2:1 balance can still split it); the answer is remembered per node, so it must not depend on the camera. New `SelectorStats.covered` counts the covered leaves in the frustum, and `stats.drawn` no longer includes them. Without a hook the selection is unchanged bit for bit. `SelectorStats` gains a required field, so code that builds one by hand must add `covered: 0`.

- `triangular-engine/lod-surface`: `cellPlanetHeights` and `<planet [world]>` now carry the optional `terrain` policy through worker baking and the cell-colour world. Terrain changes participate in bake comparison and world cache identity, keeping illustrative relief consistent between rendered terrain and CPU queries.

- `triangular-engine/atmosphere`: a far body can take the air it is seen through (Plan 081, `beyondRange`). New option `AtmosphereSurfaceOptions.beyondRange` (default false): `PlanetAtmosphere.withAtmosphere(surface, { beyondRange: true })` fades that surface's haze to the air along its view ray over the last quarter past the froxel range, instead of taking the haze of the range's far edge. Terrain is unchanged. Experimental: a whole body (a moon) tinted this way takes a strong blue cast when seen from space, so do not use it on bodies that can be seen from space until that is fixed. Limits: the haze stage is still one per surface, so a surface takes one atmosphere at a time; the blend is a quarter of the range, not yet measured on hardware.

- `triangular-engine/atmosphere`: several atmospheres in one scene (Plan 078, `bounded-backdrop`). New `AtmosphereBackdrop.ownsSky` (default true, so nothing changes for one atmosphere): set it false on every atmosphere but one and, while the camera is outside that atmosphere's air, its backdrop draws a quad around the shell's screen bounds only, with premultiplied alpha, instead of a full-screen opaque quad that wipes the other. The from-space march runs only inside those bounds. A camera inside an air always gets the full-screen sky. New `apparentAngularRadius` (half-angle of the shell seen from the camera), `minAngularRadius` (default `DEFAULT_MIN_ANGULAR_RADIUS`, 0.25 degrees; smaller bodies are not drawn at all and fade in without a pop), `coverage`, `screenBounds` and `setShell(centre, radius)` on the backdrop (`PlanetAtmosphere` supplies the shell), options `ownsSky` and `minAngularRadius` on `AtmosphereBackdropOptions` and `PlanetAtmosphereOptions.backdrop`, and the pure helpers `apparentAngularRadius`, `shellScreenBounds`, `angularRadiusFade`, `screenRectToPixels`, `screenRectCoverage`. Limits: a bounded draw dims the owner's sky by the mean transmittance; sky bodies belong to the owner; the bounds assume a symmetric frustum. See the atmosphere README.

- `triangular-test-summary` (testing CLI): new `--json` flag prints the selected runs as JSON (verdicts, case summaries, ablations, claim reviews, load, `stale`), for tools. An unknown `--suite` id now exits 1 with the known suite ids on stderr instead of printing nothing.

- `triangular-engine/jolt`: new floating-origin helper for single-precision Jolt bodies far from zero (Plan 077, `rebase-helper`). New exports `float32UlpAt(valueM)` (the float32 spacing at a magnitude), `JoltFloatingOrigin` (rebases a core `FloatingOrigin` and shifts every body in `JoltPhysicsService.bodies$`, plus bodies passed to `track`, by the same delta, without changing velocities or waking bodies) and `IJoltOriginOptions` (`thresholdM`). Scene objects and cameras are not moved; consumers move them from `origin.origin.onRebase`.

- `triangular-engine/cloud-volumes`: `<planetClouds>` inside a `<planet>` now bends into the flat map with the planet's morph instead of fading out (vertex stage, the same bend as the terrain material, with the planet's projection and centre). New optional `PlanetCloudShellOptions.morphUniforms`. A standalone shell, or one given its own `[morph]`, still fades. Limits: lit as on the globe at every morph; the sky backdrop still dissolves when the camera is high; the headless GPU position floor is about 118 m at R = 600 km (backend `asin` precision).

- `triangular-engine/lod-surface`: new `<planetSurfaceDetail [surface] [layers] [flatFeatures]>` (`PlanetSurfaceDetailComponent`, `PlanetSurfaceDetailLayer`; Plan 063). It adds a game's own surface layers (ordered, later over earlier) to a `PlanetSurfaceMaterial`, e.g. `<planetTerrain>`'s `surface()`, and optionally runs the paged flat-feature layer (runways, roads) following the camera. The library ships no runway, road or building content: games supply their layers. It does not flatten terrain under features; stamp the heights with `FlatFeatureSet.heightStamp()` in the bake. WebGPU only.

- `triangular-engine/jolt`: `<joltSoftBody>` now mirrors the parts of `SoftBodyCreationSettings` the official Jolt.js soft-body examples use. New inputs `updatePosition`, `friction`, `restitution`, `vertexRadius` and `maxLinearVelocity`; `pressure` is applied at creation; the mesh follows the body rotation; a stale bounding sphere no longer culls a moving body; geometry and material are disposed on destroy. `body$` / `body()` expose the live `Jolt.Body` after creation, and `linearDamping` defaults to `0` (was `0.1`) to match the examples. The demo `/soft-body-lab` replaces the archived `soft-body-poc`, `soft-body-tear-lab` and `soft-bend-constraint` pages: it rebuilds `soft/soft_body.html` and `soft/soft_sphere_pressure.html` and measures shape strain, mesh volume and floor penetration with `triangular-engine/testing`.

- `triangular-engine/jolt` (fix): `<joltSoftBody>` creates bodies with `CreateSoftBody` + `AddBody` (the official path) instead of `CreateAndAddSoftBody` + `TryGetBody`. The cached lock-interface handle went stale when the engine runs with worker threads and corrupted the world on teardown (`memory access out of bounds`, then a `jolt:step` fault). The component now unsubscribes from `physicsUpdated$` in `dispose()`, clears its body before removing it, removes the mesh from the scene, and keeps the creation settings until the body is destroyed because destroying them releases the shared settings. Verified with two back-to-back suite repetitions: no console errors and flat heap use.

- `triangular-engine/cloud-volumes`: `<planetClouds>` (Plan 051 option A, v1), a planet-wide 2D cloud shell for `<planet>`: procedural noise on a sphere above the surface, `coverage`, `softness`, `scale`, `drift` and `altitude` inputs, an analytic sun (orange near the terminator, no atmosphere tables yet), and radius, sun and morph taken from the enclosing `<planet>` (an input you set wins). New exports `PlanetCloudShell`, `PlanetCloudsComponent`, `cloudShellMorphFade`, `cloudShellCameraFade`. It fades out while the camera passes through the layer and fades with the morph; it does not bend into the map yet. WebGPU renderer only.

- Renderer selection: `preferredRenderer: 'webgpu'` now always selects `WebGPURenderer`, allowing its TSL-capable WebGL2 fallback when native WebGPU is unavailable. Initialization failures emit `error$` with phase `renderer-init` instead of starting a blank loop. The default remains classic WebGL.

- `triangular-engine/testing`: optional diagnostic video recordings for functional/visual cases. `TestRunAdapter.recording` supplies a page-owned capture, `TestSession` bounds its lifecycle and emits metadata-only result references, and the dev receiver stores validated video sidecars for deferred playback. Recordings are off by default and disabled for performance suites. The demo audio lab includes a camera proximity test with scene audio.

- `triangular testing media`: on-demand, manifest-linked GIF previews and labeled SVG contact sheets from saved WebM recordings or still thumbnails. Metadata listing reports paths and sizes without opening media contents; source media remains unchanged.

- `triangular testing review`: append and list attributed human or agent visual assessments separately from automated results; add normalized, toggleable SVG box/arrow annotations and generate a local viewer. Green reviewed-pass overlays require a passing review claim; amber dashed targets remain inspection-only. The CLI does not load media or call AI providers.

- Peer dependency: Three.js `^0.187.0` (from `^0.186.0`). Consumers on 0.186 must upgrade `three` to `^0.187.0` together with this release. The workspace, the engine archive and the local consumer apps now use `three@0.187.0` and `@types/three@^0.187.0`.

- `triangular-engine/lod-surface/core`: `MorphLeafMemo` and `packMorphLeavesMemo` (a memoised per-leaf pack, bit-identical to `packMorphLeaves`; Plan 059 G6i). Behaviour change for the morph preview: `LodTerrainBody.setGeometryHook` throws while `setMorphMetric(true)` is on and `setMorphMetric(true)` throws while a hook is installed; `setMorphMetric(false)` restores the culling mode set with `setMorphCulling` instead of resetting it to `'off'`.

- `triangular-engine/lod-surface`: `<planetTerrain>` now bends into the map with `<planet>`'s morph (Plan 059, step G6d and G6e; preview). New inputs `morph`, `projection` and `projectionCentre` for a terrain without a `<planet>` (inside one, the planet's win); the `engine.error$` report with phase `morph` is removed. `lod-surface/core`: `createLodSurfaceMesh({ poleFan })` and `LodTerrainSettings.poleFan` (vertex-stage pole fan; `POLE_FAN_DEFAULT_RAYS`, `PoleFanStats`, `surface.poleFanMesh`, `setPoleFanRays`, `poleFanStats`), `LodSurfaceNodes.globePosition` and `globeNormal` (with `morph`), `LodTerrainBody.setMorphMetric(on)` and `StretchMetric`'s `refreshBudget` (default 300 nodes per pass; `stats`, and `geometryMeasured` / `geometryStale` on `SelectorStats`). `TerrainPlanetMaterial` takes `morphUniforms`: cells stay on the globe, the shading normal follows the bent ground and direct shadows are off above morph 0. Limits: the pole fan is a flat-colour base sphere, relief fades as the map flattens, and the atmosphere, clouds and scattered objects do not morph yet.

- `triangular-engine/lod-surface/core`: the globe-to-map bend in the surface mesh (Plan 059, step G6b; preview, wired into `<planetTerrain>` in G6e). `createLodSurfaceMesh({ morph: true })` and `LodTerrainSettings.morph` build the anchor-relative bend into the sphere vertex stage: `setMorph(settings | morphUniforms)` (`LodMorphSettings`, `MorphUniformsLike`, `morphSettingsFromUniforms`) drives it from uniforms with no recompile, the map is `planetMapXY` (Equal Earth scaled by `PLANET_MAP_EQUAL_EARTH_SCALE`; equirectangular never blends), and at morph 0 the drawn position is today's. The CPU half (`createMorphMap`, `computeMorphFrame`, `bendPoint`, `unbendPoint`, `unbendPosition`, `referenceVertex`, `poleOrigin`), the shared vertex math over number or TSL libraries (`lod-morph-math`, `p2Position`, `latticeOffset`, `DOUBLE_LIB`, `FLOAT32_LIB`), the cut (`packMorphLeaves`, `analyseLeaf`, `leafTorn`, `isPoleFanLeaf`, `instanceCapacity`: a leaf that reaches the cut is drawn twice, fragments outside the outline are discarded) and the stage (`createMorphStage`) are exported. Within about 1 km of a pole of the projection a second lattice stage measures from the pole, and seam vertices stay bit-identical. `LodSurfaceMesh` gains `morphState`, `morphFrame`, `morphPack`, `unbend(camera)` and `setSkipPoleLeaves(on)` (for the pole fan, G6d); `LodTerrainBody` gains `setMorph`, `setMorphCulling('off' | 'bent-bounds')` (frustum culling is off above morph 0 for now) and `setGeometryHook`. Preview: until the selector's bent bounds (G6c), the pole fan (G6d) and the material, normals and shadows (G6e) are wired, `<planetTerrain>` does not draw the morph.

- `triangular-engine/lod-surface/core`: a per-node geometry hook on `LodSelector` and the stretch-aware LOD metric for the globe-to-map morph (Plan 059, step G6c; preview, wired into the terrain in G6e). `selector.setGeometryHook(hook)` (`NodeGeometryHook`, `NodeGeometry`) lets a caller measure each node itself: `hook.measure(root, level, i, j, heightLo, heightHi, out)` fills the node's ground point, up, bounding centre, bounding sphere, split box (`across`, `alongHalf`), leaf edge and cell length. `selector.invalidateGeometry()` re-measures nodes as they join the next tree (the work is counted in `geometryRefreshes`); `selector.hook` reads the hook. With no hook the selection is unchanged to the bit and nothing is allocated in the steady state. `StretchMetric` is that hook for the bent surface: it measures nodes at their morphed position through `stretchMapXY` (a worker-safe double-precision copy of `planetMapXY`; the spec proves the two equal) and the bend, so a leaf the map stretches (a pole corner is a whole edge of the map) splits where the sphere metric would not. `metric.update({ morph, projection, radiusM, basis })` is the refresh policy: node geometry is re-measured only when the morph has moved a step (`DEFAULT_STRETCH_MORPH_STEP`, 0.01, configurable) or the projection, radius or basis changes, with the lag covered by `DEFAULT_STRETCH_STALE_PAD_PER_MORPH`. At morph 0 no hook is installed, so the default selection runs; changing morph or projection never needs a new selector. `metric.selectionPoint` / `selectionNormal` give the camera in the frame the geometry was measured in (for the selector's view) and `bentPoint` / `bentNormal` the live one; the node bounds are padded for bend, sag, height range and lag so culling holds every bent vertex. Also `stretchProjectionBasis(lonDeg, latDeg)`, `STRETCH_SAG_PX` and the types `StretchBasis`, `StretchProjection`, `StretchMetricOptions`, `StretchMetricStats` and `StretchState`.

- `triangular-engine/planet-material`: the globe material's map on the CPU, in double precision (Plan 059, step G6a; preview). `planetMapXY(lon, lat, morph, projection, radius, out?)` gives the map `(x, y)` in metres for a projected longitude and latitude, exactly as `planetBentSurfaceNodes` builds it in dynamic mode: `mix((R lon, R lat), flat, morph)` with `flat` the equirectangular map (which is `(R lon, R lat)` itself, so no blend) or the Equal Earth map fitted to `2 pi R` at the equator. Also `planetMapRowHalfWidth(lat, morph, projection, radius)`, `planetMapExtents(morph, projection, radius)` and `planetMapRows(morph, projection, radius, n)` (the outline by row, for a cut or an outline clip), `planetEqualEarthRow(lat)` (the unit-sphere Equal Earth form), `PLANET_MAP_EQUAL_EARTH_SCALE` (about 1.1607) and the types `PlanetMapProjection` (`'equirectangular' | 'equal-earth'`, as `<planet [projection]>`), `PlanetMapExtents` and `PlanetMapRows`. Nothing else changes: the material, the terrain and the atmosphere are untouched. `triangular-engine/atmosphere`'s `blendedProjection` is the same Equal Earth at the unit-sphere width, so it is narrower and shorter than the material's map by `PLANET_MAP_EQUAL_EARTH_SCALE` at morph 1 and equal to it at morph 0; the atmosphere moves onto the material's map in a later step.

- **CLI preview:** add a globally installable `triangular` command with `docs` and `testing` command families. Consensus reviews get stable per-project IDs, reusable prompts, safe response updates and explicit experiment-needed outcomes. Existing `triangular-test-*` commands remain available.

- `triangular-engine/lod-surface`, root and `triangular-engine/atmosphere`: `<planet>` (`PlanetComponent`) and the `PLANET_CONTEXT` token (`PlanetContext`, in the root entry; Plan 059, step G5; preview). `<planet [radius] [sunDirection] [morph] [projection] [projectionCentre] [world] [bake]>` is a light parent (not an `Object3D`; the centre is the scene origin) that shares the radius, the sun and the globe-to-map morph with the layers inside it; a child's own input always wins and each child still works alone. It owns one `createPlanetMorphUniforms()` set (`morphUniforms`, with `morphUniform` = its `uMorph`) written from `morph`, `projection` and `projectionCentre`. With a cell-planet `world` it bakes the heights (`heights()`; `bake` defaults to an inline client, so pass `createBakeClient(...)` for a worker; failures go to `engine.error$` with phase `bake`) and gives `cellPlanet()` and `seaAlignedGlobeRadius()`. New exports: `PlanetComponent`, `PlanetWorld`, `PlanetProjection`, `PlanetProjectionCentre`, `PLANET_CONTEXT`, `PlanetContext`. `radius` is no longer required on `<planetTerrain>` and `<planetAtmosphere>` inside a `<planet>` (outside one it still has to come from the component: the terrain shows nothing and reports `engine.error$` phase `config`, the atmosphere throws in `ngOnInit`); `sunDirection` and `morph` default to the planet's, and inside a `<planet [world]>` the terrain takes the baked `heights` and makes and owns a `TerrainPlanetMaterial` unless given its own `heights` or `material`. The terrain does not bend with `morph` yet: while it is above 0 it keeps drawing the sphere and reports once on `engine.error$` (phase `morph`; the bend is step G6). Without a `<planet>` nothing changes.

- `triangular-engine/lod-surface`: `<planetTerrain>.surface` (Plan 059, step G5; preview), a read-only signal of the node material the ground is drawn with when it is a planet material: the `material` input if set, else the `TerrainPlanetMaterial` the terrain made for the enclosing `<planet [world]>`; `undefined` for the debug material or without a radius. Pass it to `<planetAtmosphere [surfaces]>` to light and haze the terrain (`surface() instanceof TerrainPlanetMaterial ? [surface()] : []`). Reading it disposes nothing; the terrain still owns the material it made. The demo page `/planet-scene` shows `<planet>`, `<planetTerrain>` and `<planetAtmosphere>` together with a `planet-scene` performance suite.

- `triangular-engine/lod-surface`: `<planetTerrain>` and `<flatTerrain>` compile each new surface mesh with `renderer.compileAsync` before drawing it (Plan 059; preview). The terrain stays hidden, still selecting, until the pipeline is built, on the first mesh and after every rebuild (`material`, `heights`, `radius`/`size`, `warp`, `patchCells`, `leafCap` or the noise switch), so a new material, the planet material most of all, no longer stalls the first frame (which made the engine's GPU timestamp readback time out). A compile that fails or takes over 60 s is reported on `engine.error$` (phase `compile`) and the terrain is shown anyway. No new inputs; other renderers are unchanged.

- `triangular-engine/lod-surface`: `groundAt(position, out?)` on `LodTerrainBody`, `<planetTerrain>` and `<flatTerrain>` (the components return `undefined` until the terrain exists), and `triangular-engine/lod-surface/core`: the pure `groundAt(source, domain, position, out?, stepM?)`, `createGroundSample()`, `defaultGroundStepM(domain, cells?)` and the `GroundSample` type (Plan 059, step G4; preview). Height, ground point, normal, up and altitude under a point from the CPU twin with detail noise, so characters and vehicles can stand on the terrain. Allocation-free with a reused `out`. Colliders and ray hits are later steps.

- `triangular-engine/lod-surface`: `TerrainPlanetMaterial`, the planet material for the LOD terrain (Plan 059, step G3; preview). `<planetTerrain [material]="new TerrainPlanetMaterial({ cellPlanet: world })">` paints the ground in the colours the globe uses for the same cell planet, with exact cell edges at any zoom, lit by scene lights; the terrain hands the material its vertex nodes and sun itself. `cellPlanet` takes the built world or the `cellPlanetHeights` description (built on the calling thread). Also `TerrainPlanetMaterial.cells` (palette updates), `cellLookupMs`, `dayNight` and `setSunDirection` (the place a future `<planet>` parent drives the sun; `<planetTerrain [sunDirection]>` already feeds it). `LodSurfaceMesh` gains `nodes` (`LodSurfaceNodes`: `up`, `normal`, `position`, `level` varyings), calls `bindLodSurfaceNodes` on a supplied material that has it (`LodSurfaceNodesConsumer`), and `setSun` reaches a material that implements `LodSurfaceSunConsumer`.

- `triangular-engine/lod-surface/core`: `buildCellPlanetLookup(world, options?)`, `cellPlanetCellColours(world)`, `resolveCellPlanetWorld(source)` and `seaAlignedGlobeRadius(radius, world | seaLevelElevation, heightScaleM)` (with `CellPlanetLookup`, `CellPlanetLookupOptions`, `CellPlanetSource`, `CELL_PLANET_LOOKUP_NEIGHBOURS`). The last gives the radius to draw the morph globe at so its sea meets the terrain's (the globe's sea is `seaLevelElevation * heightScale` above the terrain's; neither default changes).

- `triangular-engine/planet-material`: `PlanetSurfaceMaterial.setStageOverride(override | null)` (`IPlanetStageOverride`) supplies stage 1 from outside, for a mesh that is not the morph globe: context fields, shading normal and fragment mask. `context` is now a getter (same type). Without an override nothing changes: the context, normal, masks and cache key are the globe material's. New `cellVoronoiLayer()` (`ICellVoronoiLayer`, `ICellVoronoiPayload`, `CELL_VORONOI_NEIGHBOURS`): `cellLookupLayer` with exact Voronoi edges at any zoom, from the atlas cell and its neighbours' centres.

- `triangular-engine/lod-surface/core`: `cellPlanetHeights(bake, { seed, cellCount, relaxationIterations?, heightScaleM, radius, warp?, bakeK? })` bakes a `triangular-engine/worldgen` cell planet's heights (sea at 0, metres) in the app's bake worker and returns a `TextureHeightSource` for `<planetTerrain [heights]>` (Plan 059, step G2). The parameters must match the game's `buildCellPlanetWorld`. Sphere only: `<flatTerrain>` now throws a clear "use `<planetTerrain>`" error for cell-planet heights. New exports: `cellPlanetHeights`, `CellPlanetHeightsOptions`.

- `triangular-engine/lod-surface`: new entry point, the LOD terrain promoted from the demo lab (Plan 059, step G1). Behaviour and measurements are unchanged.
  - **Components:** `<planetTerrain>` (`PlanetTerrainComponent`, inputs `radius`, `heights`, `detailNoise`, `detailCells`, `leafCap`, `cellPixels`, `patchCells`, `hysteresis`, `cull`, `warp`, `material`, plus debug-material options) and `<flatTerrain>` (`FlatTerrainComponent`, `size` instead of `radius`). They attach to `engine.scene`, select every frame from the active camera, need the WebGPU renderer, and expose a `terrain` signal with the selector, stats and surface.
  - **`triangular-engine/lod-surface/core`:** framework-free and worker-safe: domains and cube warp, `LodSelector`, `LodSurfaceMesh` (optional `material`), analytic and baked height sources, `createBakeClient` and `serveBakeRequests` (the app owns a one-line worker file), `LodTerrainBody`, `TERRAIN_DEFAULTS`.
  - The demo `/lod-surface-lab` now imports from the library; its worker file stays in the app.

- `triangular-engine/characters` and `triangular-engine/procedural`: Parametric procedural **Capsule Doodle Space Cats** (four-legged).
  - **Framework-free core (`triangular-engine/characters`):** `CapsuleCatCharacterDNA`, `CAPSULE_CAT_PRESETS` (seven cats matching the concept sheet), `normalizeCapsuleCatCharacterDNA`, `generateCapsuleCatCharacterDNA`; quadruped gait sampling (`sampleCapsuleCatLocomotion`) for `idle`, `goofy_walk`, `bound_run` and `float`, with four rubber-hose leg solutions and an S-curved tail; and `projectCapsuleCatFaceState` mapping `FacialFrameState` into the cat `:3` / `MEOW` SDF mouth uniforms, googly-eye/eyelid poses, ear perk and whisker spread.
  - **Three.js assembly (`triangular-engine/procedural`):** `CapsuleCatActor`, `buildCapsuleCatBodyMesh` (horizontal capsule with `front_suit`, `full_suit` and `natural_two_tone` shader patterns plus the twin-arch cat mouth), `buildCapsuleCatFaceRig` (pointed ears, inner ears, crown tuft, wide-set googly eyes, nose and curved whiskers), `CapsuleCatTailMesh` (zero-allocation tapered S-curve), `buildCapsuleCatPaw` (fur paws or white booties with grey cuffs), and `buildCapsuleCatSpaceGear` (angled bubble helmet, dorsal pet jetpack with harness, brown/blue mini saddle packs).
  - The demo `/characters-lab` adds a **Capsule Space Cats** mode with a hero customizer and the seven-cat concept-sheet lineup.
- `triangular-engine/characters` and `triangular-engine/procedural`: Parametric procedural **Capsule Doodle** character rig, 2D SDF mouth shader, and modular space kit.
  - **Framework-free core (`triangular-engine/characters`):** `CapsuleCharacterDNA`, `CAPSULE_CHARACTER_PRESETS`, `normalizeCapsuleCharacterDNA`, `generateCapsuleCharacterDNA`; 3-point Quadratic Bezier limb IK (`solveRubberHoseLimb`, `evaluateQuadraticBezierPoint`, `evaluateQuadraticBezierTangent`), procedural gait cycles (`sampleCapsuleLocomotion`), 3D second-order spring-damper secondary motion (`stepSpringDamper3D`), and `projectCapsuleFaceState` mapping `FacialFrameState` into 2D SDF mouth uniforms and googly-eye/hemisphere-eyelid/floating-brow poses.
  - **Three.js assembly (`triangular-engine/procedural`):** `CapsuleCharacterActor`, `buildCapsuleBodyMesh` / `createCapsuleBodyMaterial` (single-mesh capsule skin/suit split + 2D SDF mouth with teeth, buck-teeth toggle, and tongue), `buildCapsuleFaceRig` (bulging googly eyes, gaze pupils, hemisphere eyelids, female eyelashes, floating eyebrows), `RubberHoseLimbMesh` (zero-allocation in-place Quadratic Bezier tube deformation), `buildCapsuleGlovedHand`, `buildCapsuleSpaceBoot`, `buildCapsuleHairKit` (11 hairstyles + facial hair + `.glb` socket adapter), and `buildCapsuleSpaceGear` (bubble helmet, twin-tank orange jetpack, comms headset, walkie-talkie, flag, and chest badges).
- **Breaking: `triangular-engine/takram` removed.** The Takram atmosphere and cloud integration is no longer part of the package, so the engine has no `@takram/three-atmosphere`, `@takram/three-clouds` or `@takram/three-geospatial` peer dependencies. Removed: `TakramModule` and the `takram-*` components, services and compat helpers, plus `THIRD_PARTY_NOTICES.md`. Consumers that imported `triangular-engine/takram` must drop that import and the three `@takram/*` packages; there is no replacement entry point. The code remains only in git history.
- Planet lighting inputs (Plan 063): the lighting stages take an optional per-pixel `normal` for the direct sun and a `directShadow` that darkens only direct sun, so a canopy, a building, its impostor and its far form get the same lighting from unlit data. `triangular-engine/atmosphere`: `PlanetAtmosphereBinding.lighting(inputs?)` with new `IAtmosphereLightingInputs`; the sky term and the sun's transmittance keep the sphere normal. `triangular-engine/planet-material`: new `IPlanetLightingInputs`, `ISimpleDayNightLightingOptions` (`normal`, `directShadow`, `skyShare`, default 0.35) as `simpleDayNightLighting(uniforms, options?)`'s second argument, and `ISunVisibilityLightingOptions` (`floor`, `directShadow`). Without the new inputs every stage builds the same graph as before. The atmosphere guide no longer claims an eclipse occluder darkens only the direct term: it darkens both, as the code always did.

- `triangular-engine/scatter`: planet scatter (Plan 063). A second scatter domain beside the terrain quadtree, and a density field shared by placement and the far form.
  - **Planet shell lattice.** `scatterPlanetLattice(layer, { centre, radiusM, windowRadiusM, maxCount?, heightAt })` places one candidate per cell of a fixed body-fixed 3-D lattice with a cell size in metres, projected to the ground from a `heightAt(direction)` callback (`null` = water or ice; up is radial, no slope rules). The window only selects cells, so placement does not depend on the window centre or size; `maxCount` keeps the nearest. Each `IScatterPlanetLayerDefinition` has its own `seed`, `cellSizeM`, `sizeRange` and `density`. Results are transferable arrays (`offsetsM` from `originM`, `yaw01`, `scale`, `cells`, `accepted`; `scatterPlanetLatticeTransferables`). Instance ids: `composeScatterPlanetInstanceId`, `scatterPlanetCellKey`. `measureScatterPlanetCover` measures the union of footprints for a far form's cover.
  - **Density field.** `IScatterDensityFieldDefinition` (octaves, `octaveOffset`, `edge`, `heightBandM`), `evaluateScatterDensityField`, `evaluateScatterDensityNoise`, `evaluateScatterHeightBand`, `scatterValueNoise3`, `scatterSmoothstep`, and the integer hashes `hashScatterLattice01` and `hashScatterLatticeCell01`.
  - **New entry `triangular-engine/scatter/tsl`:** `scatterDensityFieldNode` and its parts (`scatterLatticeHashNode`, `scatterValueNoiseNode`, `scatterDensityNoiseNode`, `scatterHeightBandNode`), the TSL twins of the CPU field; a headless spec keeps them within 0.01 of the CPU at planet scale. Kept apart so `triangular-engine/scatter` does not import `three/tsl`.
  - **Fade bands.** `computeScatterPixelFadeBand(sizeM, rule?)` with `DEFAULT_SCATTER_PIXEL_FADE_RULE` (12 px to 4 px at 1 px = 0.001 x distance), and `computeScatterWindowRadiusM(fadeEndM, recentreM)`.

- **Flat features: runways, taxiways, aprons and roads (Plan 063, scope 1–2).** New in `triangular-engine/worldgen/render/core` (framework-free, worker-safe): `FlatFeature` definitions (`IFlatSegmentFeature`: a great-circle segment of at most 45° with round ends; `IFlatRectangleFeature`: centre, `headingRad`, length, width) with `widthM`, optional `heightM` (a number, or a pair for a segment), `apronM`, `shoulderM`, `clearanceM`, `priority`, `markings` (`none`, `runway`, `taxiway`, `road`) and `surface` (`asphalt`, `concrete`). `FlatFeatureSet` flattens the height source (`heightStamp()` for the worker pipeline's `modifyElevation`, `stampElevation()` on the CPU): a function of the body-frame direction only, so every terrain LOD gets the same height; overlaps blend in ascending priority, so the higher-priority feature holds its height at crossings. `isInClearance()` and `nearest()` answer clearance queries (for scatter later). `FlatFeaturePageWindow` keeps per-page feature lists around the camera, selected as pages stream in (`update(cameraDirection, altitudeM)`, `stats`), packed into two float textures. Helpers `flatFeatureFrame`, `flatFeatureOffset`, `resolveFlatFeature`, `flatFeatureSignedDistanceM`, `flatFeatureStampWeight`, `flatFeatureHeightAt`, `flatFeaturePageBounds`. New in `triangular-engine/planet-material`: `flatFeatureLayer(pages, options?)` paints them (box and capsule SDFs over a short per-page list, explicit-level texture reads, highest-priority markings at crossings, sub-pixel features spread at their area weight); `roadLayer` stays a standalone example. Guides: the `worldgen/render` and `planet-material` READMEs.
- `triangular-test-run`: `--noisy` for quick iterations while the machine is in use. It skips the quiet-GPU wait (the away-switch rule is unchanged: visible profiles wait, headless does not) and tags the run `testLoad=noisy`; other runs are tagged `clean`. Every run samples GPU and CPU load every 3 s and lists known heavy programs (game, game-client, ide, agent; one `tasklist` call at start and end), saved as `<result>.load.json`. `triangular-test-summary` prints `load: noisy gpu 45/80% cpu 30/60% [game-client, ide]`. `triangular-engine/testing`: new optional `testLoad` launch parameter, `TestLoad`, `TestRunOptions.load`, `TestRunResult.load` and index `load` (absent counts as clean); suite versions and measurements are unchanged. `baselineCandidates` lists runs of the same profile and load first; `defaultBaseline` only picks a run of the same profile and load (new `runLoad`, `sameCondition`). Noisy runs are good for correctness, counts and same-run A/B; absolute timings and baselines need a clean run.
- `triangular-test-run`: `--profile headless-hardware` now starts hidden headless Chrome (`--headless=new`, `--enable-gpu --ignore-gpu-blocklist --use-angle=d3d11 --enable-unsafe-webgpu`, no SwiftShader) at a fixed `--window-size` (default `1707x872` at scale factor 1.5, the size of headed full-screen runs) and no longer waits for the "I'm away" switch; the quiet-GPU check still runs. Visible profiles are unchanged, and the run stays inconclusive.
- `triangular-test-run`: the unattended test Chrome now keeps rendering when other windows cover it (`--disable-backgrounding-occluded-windows`, `--disable-features=CalculateNativeWinOcclusion`, with the existing renderer and timer flags), so the owner can keep working meanwhile; minimized is untested. A run that times out is now reported as "timed out" with the minutes waited instead of "Chrome closed".
- `triangular-engine/development-map`: exported `buildDevelopmentMapProject` and supporting types (`EngineeringRecordsManifest`, `EngineeringManifestDocument`, `MapExampleSource`, `MapBranchSource`, `MapProjectSource`, `BuildDevelopmentMapProjectOptions`). It supports zero-config automatic derivation of branches, example cards, and test evidence from manifest documents, as well as explicit project source definitions.
- `triangular docs records manifest`: added `--export-docs <dir>` flag to automatically sync all mapped plan and engineering record Markdown files into the target public/static directory. Added plan frontmatter parsing for `branch`, `example_id`, `example_title`, `example_href`, and `evidence_suites`.
- `triangular-engine/development-map`: new standalone Angular entry with the normalized `DevelopmentMapProject` contract and `<tri-development-map>` viewer. Apps provide their own document, route, thumbnail and test-result adapters.
- Development map cards now render Mermaid topology from explicit example, phase, concern and document relationships; `@daxur-studios/mermaid-runtime` is an optional peer for this entry point.
- Development map relationship previews open a larger pan/zoom Mermaid Runtime graph with a node inspector, type-specific inline SVG icons, and expanded source details.

- **Documentation ships with each entry point (Plan 064).** Entry-specific guides moved into their entry's `README.md`, which the package ships next to the entry's code: `atmosphere`, `planet-material`, `testing`, `gpu-data-flow`, `procedural`, `worldgen/render` (cell planets), `rapier` (physics), `jolt`, `pmndrs` and `characters` (facial animation). `docs/` is now part of the package with the cross-cutting guides. The root README is an index of entry guides, the shipped `triangular-engine` skill folds in the agent conventions from the former `docs/ai-agents.md` and points at the entry guides, and public symbols are documented with TSDoc for IDE hovers. Removed paths: `docs/ai-agents.md`, `docs/atmosphere.md`, `docs/cell-planets.md`, `docs/facial-animation.md`, `docs/gpu-data-flow.md`, `docs/jolt-physics.md`, `docs/physics.md`, `docs/planet-material.md`, `docs/pmndrs.md`, `docs/procedural.md` and `docs/testing.md`. Update any link that pointed at them to the entry's `README.md`. No API changed.
- `triangular-engine/testing`: `testCases` launch-link parameter runs a chosen list of cases as a batch. Entries are scenario ids of the link's suite or `<suiteId>@<version>/<scenarioId>`; unknown, empty, repeated or more than `MAX_TEST_CASES` (50) entries fail visibly. `TestLaunchSelection.cases` carries the resolved list; the runner pre-fills its batch and, with autostart, runs it in the link's mode. New `buildTestBatchLaunchUrl(...)` and a **Copy batch link** button next to **Run batch**; `buildTestLaunchUrl` drops `testCases` from the base URL.
- `triangular-engine/testing`: **Run all** keeps A/B suites in one session instead of splitting each round into a separate result with missing comparison arms. The main button is labelled **Run suite** and clears stale batch summaries. Independent suites retain incremental per-scenario saves; manually assembled batches remain separate runs.

- `triangular-engine/testing`: CPU performance work (Plan 060). All additions are optional; existing suites behave as before.
  - **New entry `triangular-engine/testing/core`** (no Angular, imports in Node; `triangular-engine/testing` re-exports it): `createSpanRecorder(names, { unit?, capacity?, group? })` (`begin/end/time/beginRound/endRound(iterations?)/metrics/reset`, calibrated timer cost removed; metrics per span plus `unattributed` and `total`), `measureCpuCase`, `iqrOutliers`, `scalingExponent`, `yieldToEventLoop`, `metric`, `timeMetric`, `waitFor`, `describeTimer`, `describeJsEngine`, `jsEngineFamily`, `nowMs`, `CpuMetric`.
  - **`cpuBench({ setup, run, counts, spans?, warmupIterations?, batchTargetMs?, minSamples?, maxSamples?, durationMs?, quickMs?, teardown? })`**: auto-batched, not frame-paced CPU cases with `timeUs`, `usPerUnit`, optional span breakdown, outlier count and `scalingExponent` in `details`. `bench.suite(meta)` and `bench.adapter`.
  - **Contracts.** `TestMetric.group`/`share`; `TestSuite.evidence: 'gpu' | 'cpu'` and `TestRunAdapter.cpuOnly` skip the GPU vendor and headless rules, focus watch, ready gate and thumbnails (`CPU_ONLY_LIMITATION` on each case); `TestScenario.warmupIterations` with `modeWarmupIterations` and `QUICK_WARMUP_ITERATIONS`; `TestBaseline.tolerances` (`TestTolerance { rel?, abs? }`) and `jsEngine`; `environment.jsEngine` on every run, and a baseline from another engine family is skipped with a note.
  - **Baseline floor.** The 0.05 absolute floor now applies to `ms` metrics only (`defaultMinRegression(unit)`); other units default to 0. `triangular-test-baseline --tolerance name=rel[,abs]`.
  - **Helpers** in `testing`: `onFrames`, `waitRenderedFrames`, `timedWindow`, `scenarioFactory`, `simpleAdapter`.
  - **Runner.** The quick-mode settle check re-evaluates a series only after it grew by 10 % (`createSettleChecker`); previously each 100 ms poll copied and sorted the whole series three times.
  - **Reading results.** Receiver index metrics carry `group`/`share`; `triangular-test-summary` prints `breakdown <group>:` tables sorted by share; the results page lists them last with the percentage; `changeKind` treats `µs` and `ns` like `ms`.
- `triangular-engine/atmosphere`: stars, moons and other bodies in the sky, seen through the air (Plan 049, Phase 5).
  - **Stars.** `PlanetAtmosphere.stars` (brightness, default 0) and `starRotation`; `<planetAtmosphere [stars]>`. Drawn by `AtmosphereBackdrop` (new uniforms `stars`, `starFrame`, `pixelAngle`, which `update(renderer, camera)` sets from the camera). New `starField(dir, pixelAngle, layers?)` (TSL), its CPU twin `starFieldAt`, `starFieldCell`, `starFieldStar`, `starHash`, `STAR_FIELD_LAYERS` and the fade constants.
  - **Sky bodies.** New `AtmosphereSkyBody` (`angularRadiusDeg`, `albedo`, `emission`, `lit`; `setDirections(world, sun)`), and `PlanetAtmosphere.addSkyBody({ direction, ... })` / `removeSkyBody` / `skyBodies`, whose `direction` is in the body frame.
  - **Any sky object.** `AtmosphereBackdrop.atmosphereSky(worldDir)` → `{ inscatter, transmittance }` and `skyObject(radiance, worldDir)` for your own TSL materials; `objectAir` uniform.
  - **Breaking (unreleased API):** `PlanetAtmosphere.object` is now a group holding the sky mesh and the bodies, not the sky mesh itself. Hide the sky with `sky = false` or `backdrop.mesh.visible`.
- `triangular-engine/testing`: a scenario's own quick length, so timed actions get a quick mode too. `TestScenario.quickMs` (at most `durationMs`, checked by `validateTestHistory`) is the scenario's length in quick mode: the most a watched window runs, the length of an unwatched one (in place of `QUICK_WINDOW_MS`), and of a timed action. New `modeActionMs(scenario, mode)`: how long a sweep or fly-by runs in a mode (`quickMs` in quick mode when set, otherwise `durationMs`). An adapter whose motion follows `durationMs` can now set `windowModes` and time its motion with `modeActionMs`. `modeWindowMs` returns `quickMs ?? durationMs` in quick mode. Standard and soak are unchanged.
- `triangular-engine/gpu-data-flow`: new entry with the reusable CPU/GPU/worker data-flow core (Plan 055, Phase 1b). Preview.
  - **`UploadRing`** (`enqueue`, `flush`, `setBudget`): writes up to `bytesPerFrame` per frame, splits larger writes, queue depth and peak are metrics.
  - **`ReadbackRing`** (`request`, `poll`): fixed-size slots, never awaited in a frame; each `ReadbackResult` carries the request frame, a caller tag, `latencyMs` (submit to usable) and `latencyFrames`; a full ring drops and counts the request.
  - **`DoubleBuffer`**, **`CapacityGuard`** and **`GpuCapacityError`**: buffer creation and growth are checked against `maxStorageBufferBindingSize`, `maxUniformBufferBindingSize` and `maxBufferSize` (with optional headroom and a total budget) before anything is created.
  - **`JobScheduler`**: separate `gpu` and `worker` lanes with per-frame cost budgets, priorities and an in-flight cap.
  - **`LatencyWindow`** and plain-data `telemetry()` on every part.
  - Logic sits behind the small `FlowDevice` interface; `createWebGpuFlowDevice`, `webGpuDeviceOf(renderer)` and `adoptGpuBuffer` bind it to a raw `GPUDevice` or three's `WebGPURenderer`. Test target: `npm run test:triangular-engine:gpu-data-flow`.
- `triangular-engine/atmosphere`: one object and one component to put the atmosphere on a game's planet (Plan 049, Phase 4a).
  - **`PlanetAtmosphere`** owns the model, sky-view table, backdrop and binding. `withAtmosphere(surface, { lighting?, haze? })` / `withoutAtmosphere(surface)` put the lighting (stage 4) and haze (stage 6) stages on a planet or ocean material, gated by `enabled` (a uniform branch, no recompile). `configure({ preset, profile, radiusM, thickness, radiusUnits })` rebakes only when the air or the size changed. `update(renderer, camera)` once per frame before rendering; `dispose()` removes the stages and the sky. Properties `sunDirection`, `exposure`, `enabled`, `sky`, `morph`, `lastBakeMs`; `object` is the sky mesh.
  - **`<planetAtmosphere>`** (`PlanetAtmosphereComponent`): inputs `preset`, `profile`, `radius` (required), `radiusUnits`, `thickness`, `planet`, `surfaces`, `lighting`, `haze`, `sunDirection`, `morph`, `exposure`, `enabled`, `sky`, `aerialPerspective`; updates in `beforeRender$`; `atmosphere()` signal.
  - New types `IAtmosphereSurface` (structural, so the entry still does not import `planet-material`), `AtmosphereSurfaceOptions`, `PlanetAtmosphereShape`, `PlanetAtmosphereOptions`, `PlanetAtmospherePresetId`, `AtmosphereLightingStage`, `AtmosphereHazeStage`.
  - `PlanetAtmosphereBinding`: new option `morph` (share the material's morph uniform); `refreshScale(radiusUnits?)` also takes a new mesh radius.
- `triangular-engine/testing`: the default whole-run timeout grows with the suite (180 s plus every scenario's warm-up and window, times the repetitions) in every mode, not only soak, so long standard suites no longer time out on their last scenarios.
- `triangular-engine/testing`: unattended runs and a quieter machine warning.
  - **New bin `triangular-test-run`** (`npm run test:run` in this workspace): `--url <page> --suite <id> --version <n>` checks that the page's receiver saves to this repo, queues machine-wide (one ticket per launcher in `triangular-test-queue/` in the OS temp folder, oldest live ticket first, dead tickets removed), waits while an "I'm away" switch file (`triangular-test-away.json` in the OS temp folder) exists and is off or expired (`--away-wait-min`), waits for a quiet GPU (median load at most `--quiet-pct`, no non-browser process on the GPU), opens a throwaway full-screen Chrome with `--enable-webgpu-developer-features` at the suite's autostart link, waits for the saved `index.jsonl` row, closes that Chrome and prints the summary. Exit codes 0 pass, 1 not passed, 2 no result, 3 never away or never quiet, 4 setup error. See `docs/testing.md`, "Unattended runs".
  - **Machine warning fix.** `gpu-busy-before-start` no longer fires for the Windows compositor (`dwm.exe`, listed by `nvidia-smi` as `[Insufficient Permissions]`), which set it on every Windows run. Exported `SYSTEM_GPU_PROCESS`.
- `triangular-engine/planet-material`: `planetMorphGraph`'s morphed normal is now evaluated in the vertex stage and passed as a varying (`vMorphedNormal`, one inter-stage slot, not created with `lightingTurn`). It used to be rebuilt in the fragment stage from `positionLocal - positionGeometry`, which there is the varying of the already-replaced `positionNode`. With a material `positionNode` such as a camera-relative position, the batch offset became minus the camera position, the dynamic projection's longitude followed the view direction and the normal broke along a hard line at mid-morph. Batched terrain was affected in a milder form (the offset included the morph displacement, so the normal was slightly off for 0 < morph < 1; at morph 0 the displacement is zero). `lightingTurn` is no longer needed as a workaround.
- `triangular-engine/testing`: budgets and a committed baseline make `performanceVerdict` computed.
  - **API.** `TestScenario.budgets` (`Record<metric, TestBudget>`, `TestBudget = { p95?, median? }`, the metric's own unit), `TestSuite.baseline` (`TestBaseline`: `runId`, `recordedAt`, `mode`, `gpu?`, `cases`, `maxRegression?` default 0.10, `minRegression?` default 0.05), `TestCaseResult.performanceChecks` (`TestPerformanceCheck`), `TestRunResult.performanceNotes`. `performanceVerdict` gains `pass` and `fail`.
  - **Rules.** `not-run` for functional suites; `inconclusive` for a failed or cancelled run, a validity issue, or a budgeted or baselined metric without a summary (unless `optional`); `unassessed` without budgets or an applicable baseline; else `fail` if any check failed, otherwise `pass`. A baseline applies only to a run of its own mode (otherwise a note). A baseline regression fails only above both `base * (1 + maxRegression)` and `base + minRegression`.
  - **Helpers.** Exported `assessPerformance`, `baselineFromRun`, `DEFAULT_MAX_REGRESSION`, `DEFAULT_MIN_REGRESSION`. New bin `triangular-test-baseline <result.json> [--metrics a,b]` (`npm run test:baseline` in this workspace) prints the baseline JSON of a saved run.
  - **Receiver and summary.** Failed checks join the case's `failed` list (`PERF ...`) and `performanceNotes` join the index line; `triangular-test-summary` prints both.
- `triangular-engine/testing`: the test receiver is safe to run beside other apps' receivers on one machine.
  - **Identity.** `GET /__triangular-test-sink` answers `{ ok: true, receiver: 'triangular-test', root }`, where `root` is the first 12 hex characters of the SHA-256 of the receiver's output folder. `ok` is unchanged.
  - **Port ownership.** On `EADDRINUSE` the receiver probes that identity. The same `root` means its own receiver: it reuses it and exits 0. Anything else (no answer, non-JSON, another server, another folder's receiver) prints the port and what answered, and exits 1. `triangular-test-proxy.cjs` prints a banner when its receiver exits with an error.
  - **Router.** With `DAXUR_TEST_SINK` set (by a router that runs the receiver itself), the proxy spawns no receiver and only returns the forwarding mapping.
  - **Port.** The default and the repo's `triangular-test.config.json` port move from 4223 to 4723, outside the dev-server 42xx range. Apps with a configured 42xx port should move it.
  - **Timing lock.** Timed cases take a machine-wide lock file in the OS temp folder (`triangular-test-measuring.json`: `root`, `runId`, `scenarioId`, `repetition`, `pid`, `expiresAt`), kept alive by a heartbeat. A stale lock (expired, or its pid is gone) is taken over. `prepare` waits for another root's live lock within the existing preflight bound. A case that overlaps another app's measurement gets the `other-app-measuring` machine warning, and the run lists it, so `npm run test:summary` prints it. Runs without machine sampling do not take the lock.
- `triangular-engine/testing`: case thumbnails and a results page.
  - **Thumbnails.** `TestRunAdapter.thumbnail?(scenario, context): Promise<readonly Blob[] | undefined>` (not `capture`, which is the state snapshot). `TestSession` calls it once per kept case after `measure` has returned: never in warmup or the window, and not for an attempt that is redone after focus loss. The focus listeners and the machine `stop` message are closed first, so the capture cannot add a validity issue, a redo or load to the case's machine block. It honors the run's abort signal and `THUMBNAIL_TIMEOUT_MS` (10 s); a failure becomes a case limitation, never a failed case. Pictures over `MAX_THUMBNAIL_BYTES` (64 KB) or `MAX_RUN_THUMBNAIL_BYTES` (2 MB per run), or more than `MAX_CASE_THUMBNAILS` (4) per case, are dropped with a limitation. On by default when the result sink is on; `TestRunOptions.thumbnails`, `TestRunOptions.onThumbnails` (`TestCaseThumbnails`), the runner's **Case thumbnails** checkbox and the `testThumbnails=0` launch parameter (`TestLaunchSelection.thumbnails`, a sixth `thumbnails` argument of `buildTestLaunchUrl`) control it. New exports: `keepThumbnails`, `encodeThumbnailUploads`, `TestThumbnailUpload`, `KeptThumbnails` and the constants above. `TestCaseResult.thumbnails` is set by the receiver in the saved result only. The testing entry still imports no engine code: the page takes the picture.
  - **Receiver.** The runner sends the images in the result POST as base64 `thumbnailUploads`; the `triangular-test-receiver` bin checks size and file signature (WebP, PNG, JPEG), writes `<suite>@v<n>/<result-file-stem>/<case>-r<rep>-<i>.webp` next to the result, and keeps only names relative to the output folder in the stored result and in the index line (`cases.<id>.thumbnails`). Its reply lists `thumbnails` and `dropped`; config keys `maxImageBytes` and `maxRunImageBytes`. New read routes on the sink path (loopback origins only): `GET /runs?limit=`, `GET /run?file=` and `GET /image?file=`, with per-segment name checks and a real-path check against the output folder. `saveRunWithImages` and `resolveStored` are exported next to `saveRun`; the index line now also carries `repetitions`.
  - **`TestResultsComponent`** (`<tri-test-results>`, inputs `receiver`, `targets`, `autoplay`) and `TestThumbnailComponent`: a run list (suite@version, mode, GPU, date, commit, verdicts, counts; filters), a run detail (thumbnail, median and p95, window, redos, A/B outcomes and problems through `digestTestRun`, and the change from a baseline of the same suite version and mode, default the previous run) and a two-run compare. Looping multi-frame thumbnails on hover, focus or tap (autoplay on request, nothing moving with `prefers-reduced-motion`). Pure helpers exported from `test-results`: `parseTestRunIndex`, `filterRuns`, `baselineCandidates`, `defaultBaseline`, `compareToBaseline`, `changeKind`, `pairCases`, `thumbnailFrames` and the URL builders. The demo app hosts it at `/tests`.
- `triangular-engine/testing`: run modes, focus-loss redo, a compact runner and A/B suites.
  - **Modes** (`TestMode`: `quick`, `standard`, `soak`; `TestRunOptions.mode`, `testMode` in launch links, `TestRunResult.mode`). Quick cuts warmup to 0.5 s and ends each window once the watched series settle (halves agree on median within 5 % and p95 within 10 %, or within the series' timer step; at least 1 s and 60 samples, at most `durationMs`); soak runs at least 60 s and reports each series' drift. They need an adapter that times its window with the new `TestContext.measureWindow(scenario, series?)` and sets `TestRunAdapter.windowModes`; others run `standard` only. Cases keep their `window` (`TestWindow`). New exports: `TEST_MODES`, `runMeasureWindow`, `seriesSettled`, `seriesDrift`, `modeWarmupMs`, `modeWindowMs`, the `QUICK_*` and `SOAK_WINDOW_MS` constants, `TestSettleSeries`, `TestWindow`. **Breaking for hand-built contexts:** `TestContext` gains the required `mode` and `measureWindow`.
  - **Focus loss:** a case whose page is hidden or loses focus during warmup or measurement now stops, the run pauses (new phase `paused`, timeout stopped) until the page is back, and the case is redone, at most `MAX_FOCUS_RETRIES` (2) times; then the loss is recorded as before. A page never focused in the run is not waited for. Cases keep `retries`; progress carries `retry` and `pausedReason`.
  - **Runner:** one result card (status, counts, saved file, A/B outcomes, problems) with per-case output under Details, a mode selector, and **Copy for agent** (`testRunAgentText`, `digestTestRun`, `ablationText`). Profile and repetitions moved under More options; **Run** replaces **Run selected**. A finished run (not cancelled) copies the agent text to the clipboard by itself once its save has settled, in a focused tab only (`copyOnFinish` input, default on; the viewer's **Copy for agent when done** checkbox is remembered in `localStorage`); never after a visual review. A sink reply that is not the receiver's JSON `{ ok: true }` (a dev server without the sink proxy answers 200 with its app HTML) now shows "Result not saved" instead of a save without a file.
  - **A/B suites:** `TestSuite.ablation` (`TestAblationSpec`) and `TestScenario.ablation` (`{ group, arm }`) make `TestSession` run `compareAblation` per group and metric into `TestRunResult.ablations` (`TestAblationOutcome`, exported `ablationOutcomes`). `validateTestHistory` rejects rounds without a suite ablation and ablation suites without metrics or rounds.
  - The receiver indexes `mode`, each case's window and redos, and the A/B outcomes (non-standard modes also name the result file); `triangular-test-summary` prints them. `nearestRankPercentile` and `summarizeTestSamples` moved to an internal module and are still exported.
- Engine: `EngineService.render` now skips the frame, the CSS renderers, `renderComplete$` and the `gpuTiming` timestamp resolve while the renderer's drawing buffer is 0 wide or 0 high (a hidden or collapsed container). `WebGPURenderer` used to log a stream of "texture size is empty" / "Could not create a swapchain texture of size 0" validation errors. Rendering resumes on the next frame once a resize gives the buffer a real size; the WebGL path draws as before whenever the buffer has a size.
- Engine: `FrameSampler.gpuSamples` reads the open window's whole-render GPU samples so far (for a settle check).

- Engine `gpuTiming` now splits GPU time per render pass. The engine wraps the renderer inspector's `beginRender` (a Three.js inspector keeps working) to name each timestamped pass `scene`, `shadow`, `output` (tone mapping and colour space) or `fullscreen`, then splits each readback into whole frames. A `FrameSampler` window's summary gains `gpuPasses` (`IGpuPassSummary`): per-frame `total`, `byKind` and `byLabel` series (`count`, `medianMs`, `p95Ms`, `samples`), the inferred timestamp `resolution`, and a `selfTest`. The self-test fails on a timestamp with no recorded pass, a frame missing a pass, a repeated (stale) batch, a frame whose passes do not add up to the Three.js total, or rounded timestamps (a step of 10 µs or more; enable Chrome's WebGPU Developer Features flag). New exports: `GpuPassRecorder`, `classifyRenderPass`, `timestampUidFrame`, `timestampResolution`, `summarizeGpuPasses`, `GPU_PASS_KINDS`, `QUANTIZED_TIMESTAMP_NS`, `FrameSampler.recordGpuPasses`, `FPSController.recordGpuPasses` and the types `GpuPassKind`, `GpuPassInfo`, `GpuFramePasses`, `GpuTimestampBatch`, `TimestampResolution`, `IGpuPassStat`, `IGpuPassSummary`, `IGpuTimerSelfTest`, `IGpuPassBatchRecord`. WebGPU times passes, not meshes: separate one object's cost with its own pass or an ablation. Compute passes are not split yet.

- `triangular-engine/testing`: a performance run with a `machineSink` now waits for the receiver's `prepare` reply before its first case, so the machine preflight (about 1-3 s) no longer overlaps the first measurement and `preflight-overlapped-measurement` no longer appears on a healthy run. The `triangular-test-receiver` answers `/machine/prepare` once the preflight settles (bounded at 8 s; a hung probe replies `preflight: 'pending'`); the page waits at most the new exported `MACHINE_PREPARE_TIMEOUT_MS` (10 s) and a missing or slow receiver never fails the run. `sendMachineMessage` keeps its 1 s default for `start` and `stop`. The `overlapped` flag and its warning remain for receivers that still overlap.

- `triangular-engine/testing`: new pure `compareAblation(rounds, { maxSpread, statistic })` for ABAB comparisons of a baseline (`A`) against a feature (`B`) from alternating rounds. Each round reduces to its median or p95, each arm to the median of those; the result carries `difference`, `relative`, per-arm `spread`, a `noiseBand` (half the min-to-max range of each arm's round numbers, combined as a root sum of squares) and a `verdict` of `faster`, `slower`, `no-difference`, `rejected` (spread above 15 % by default) or `invalid` (with `reasons`). Also exports `AblationRound`, `AblationOptions`, `AblationResult`, `AblationArmResult`, `AblationArm`, `AblationStatistic` and `AblationVerdict`.

- Engine renderers now ask for the high-performance GPU: `powerPreference` defaults to `'high-performance'` for both `WebGLRenderer` and `WebGPURenderer` (the discrete GPU on hybrid laptops; Chrome otherwise handed WebGPU the integrated one). A scene that wants less passes `powerPreference: 'low-power'` (or `'default'`) in `webGLRendererParameters` / `webGpuRendererParameters`. The browser may still ignore the request.

- `triangular-engine/testing`: `<tri-test-runner>` now saves results by default in dev builds (`resultSink` defaults to `true`; pass `false` to opt out). Production builds still never post. A page that forgot the input used to lose its runs silently to the receiver.

- `triangular-engine/testing`: timing runs record the machine state behind them. New exports `describeGpuAdapter` / `describeRendererGpu` (flat `gpu.backend`, `gpu.vendor`, `gpu.architecture`, `gpu.device`, `gpu.description` settings for an adapter's `environment()`; Three.js renderers via `backend.device.adapterInfo`), `gpuVendorIssue`, `sendMachineMessage` and the types `TestGpuAdapterInfo`, `TestGpuBackend`, `TestRendererGpuSource`, `TestMachineMessage`. `TestSuite.expectedGpuVendor` marks timing cases on another (or an unrecorded) GPU vendor invalid. With `resultSink` on in a dev build, a performance run sends fire-and-forget `prepare` / `start` / `stop` messages (`POST <sink>/machine/<kind>`, one-second timeout, never blocks or fails a run; `TestRunOptions.machineSink`). The `triangular-test-receiver` bin samples CPU load, free RAM and, when `nvidia-smi` exists, GPU utilisation, VRAM, temperature, power, clock, P-state and throttle reasons between `start` and `stop` (nearest-rank `n/min/med/p95/max` per case under `machine`), runs a once-per-run preflight (Windows AC or battery, power scheme, heaviest processes, GPU memory holders; process names only in the result file) and marks the run with `machine.warnings` such as `on-battery` and `gpu-busy-before-start` (a non-browser process on the GPU before the run; placeholder thresholds otherwise). `triangular-test-summary` prints one `machine:` line per run. New file `bin/triangular-test-machine.mjs`; the receiver's `createReceiver` takes an injectable `monitor`.

- `triangular-engine/testing`: every metric in a result gains a `summary` (`TestMetricSummary`: `count`, `min`, `median`, `p95`, `max`, nearest rank), and the entry exports `nearestRankPercentile` and `summarizeTestSamples`. `<tri-test-runner>` uses the same percentile. The `triangular-test-receiver` bin stores samples rounded to 3 decimals with numeric arrays on one line (about a third of the former file size) and writes `errors` plus per-scenario metric summaries and failed checks into each `index.jsonl` line. `triangular-test-summary` reads those lines without opening result files (older lines fall back to the file), prints constant metrics once and adds `--metric <text>`.

- `triangular-engine/worldgen` adds experimental, opt-in `ICellPlanetWorldParams.terrain` / `IPlanetSurfaceParams.illustrativeTerrain` (`IIllustrativeTerrainConfig`, version 1): independently scaled lowlands, angular mountain/volcano silhouettes, and stable resolved worker cache identity. Existing defaults and graph/cell identity are preserved. `/illustrative-cell-planet` provides a reactive-form same-world comparison and shared-runner look/diagnostic suites; fixed tessellation, close atlas aliasing and pending hardware/visual acceptance are explicit limits.

- `triangular-engine/planet-material` adds `checkerDebugLayer`: a debug checkerboard as a surface layer (the atmosphere lab's ground checker and graticule, in reusable form). Cells live in geography (`latLon`, radians) or map UV, are anti-aliased with `fwidth` (sub-pixel cells fade to grey, on both WebGPU and the WebGL2 fallback), and it reads only the planet context, so it needs no vertex attributes. `enabled`, `strength` and `cellSize` are live uniforms (a toggle never recompiles); `lines` adds a pixel-wide graticule. Also exports the `filteredSquareWave`, `checkerParity` and `cellGridLine` `Fn`s. `cell-planet-tsl` exposes it with `?checker=1`.

- `triangular-engine/testing`: `<tri-test-runner>` gains the opt-in `resultSink` input (`true` = same-origin `/__triangular-test-sink`, or a URL; dev builds only) that POSTs each finished run and each visual review as JSON and shows "Result saved: <file>" or "Result not saved (receiver unreachable): use Download JSON." Also exports `DEFAULT_TEST_SINK_PATH`. New package bins: `triangular-test-receiver` (dependency-free loopback receiver writing `artifacts/test-runs/<suite>@v<version>/<timestamp>_<profile>_<hash>.json` and an `index.jsonl` line, stamped with a code fingerprint from git HEAD plus a working-tree diff hash over `triangular-test.config.json` paths), `triangular-test-summary` (compact table with stale flags) and `bin/triangular-test-proxy.cjs` (an `ng serve` proxy helper that starts the receiver and forwards the sink path).

- `triangular-engine/testing` passes the applied scenario to `ready(context, scenario)`, supports explicitly optional unavailable metrics while retaining required-metric validity, and displays individual checks and case/run errors. Updated the consumer skill, adapter recipe and evidence guide with review defaults, host control locking and compact artifact handoff.

- Packaged the `triangular-engine-testing` agent skill with a game adapter recipe, linked from the main engine skill and testing guides. Installed consumers can read `skills/triangular-engine-testing/SKILL.md` to integrate the reusable runner and author one-click tests.

- Added the opt-in `triangular-engine/testing` entry: `TestRunnerComponent`, `TestSession`, typed scenario/suite/result contracts and URL helpers. Supports reactive-form selection, append-only history with Run latest, static or moving application adapters, cancellation/timeout/restoration, JSON results and separate observer review. The cloud lab is the first integration, with a locally packaged shared UI slider; timings remain diagnostic and no accepted performance baseline is implied.

- `triangular-engine/atmosphere` adds the bent planet (experimental, Plan 049 Phase 3a): `bend()` and the curvature-form helpers (`curvatureAltitude`, `curvatureUp`, `rayAtAltitude`, `bentMapCoords`, `mapMaskFactor`) as pure maths, and `BentAtmosphere`, the globe's ray march on a sphere of radius `1/k` with a map mask and a `real`/`alwaysDay` sun. Used by the `/atmosphere-lab` spike; not yet on the cell planet. Also experimental: `sunDip` / `sunHorizonCos` (the horizon dip from the current curvature), `rayExitRect`, Equal Earth (`blendedProjection`, `projectionRows`), `BentAtmosphere.sunLight` / `skyGate` / `mapRow` and the `bent` option of `AtmosphereSkyViewLut` (the sky-view table for the sphere of radius `1/k`).
- Peer dependency ranges moved to Three.js `^0.186.0` (from `^0.183.0`), `three-mesh-bvh` to `^0.9.16` and `postprocessing` to `^6.39.5`. Consumers on Three.js 0.183 must upgrade `three` to `^0.186.0` together with this release.
- `TerrainSurfaceComponent` accepts an optional `telemetrySection` input. When set, the surface adds its LOD and draw counts (desired, resident, queued, draw calls, resident triangles, resident geometry MB and the level histogram) to the **Copy for Agent** report under that name. Unset, the default, it adds nothing.
- `IPerformanceDropEvent.pageSections` holds the `FPSController.telemetry` sections as they read when a frame drop was detected. The **Copy for Agent** report prints them under `drop_event` as `at drop:`, so a drop shows the page state from that second rather than from when the report was copied.
- `FPSController.telemetry` (a `TelemetrySections` registry) lets pages add named sections to the **Copy for Agent** report, after the engine's own block. Register with `register(name, () => values)`, which returns a function that removes the section; values are read only when the report is copied, and a throwing section is reported as an error without stopping the copy.
- `TerrainSurfaceComponent` accepts an optional `patchVisibility` (`ITerrainSurfacePatchVisibility`): resident patches it rejects stay resident but aren't drawn, re-evaluated whenever selection runs. Batched patches no longer compact the batch on every swap (freed space is reclaimed when an install doesn't fit), and with `frustumCulled=false` the batch skips per-object culling and depth sorting.
- `TerrainSurfaceComponent` generates visible work first and can pace installs. `ITerrainSurfacePatchVisibility.estimate` (optional) answers visibility from an address before a patch is meshed; a replacement group (every selected patch over one resident patch, which installs together) none of whose patches may be visible is queued behind everything else but still generated, so the cut completes. The new `maxInstallsPerFrame` input (default 0, unlimited) caps patches installed per update, nearest group first; it never splits a replacement group, so a frame installs at least one whole group. The cell planet selector's `patchVisibility` implements `estimate`, and `CellPlanetMorphStreamingViewComponent` forwards `maxInstallsPerFrame`.
- `createCellPlanetMorphSurfaceSelector` tests patches against the frustum exactly on the globe instead of with a padded box, and takes the terrain height range from measured patches (or the new `reliefRangeM`) instead of ±2× `heightScaleM`, so far fewer hidden patches are refined. Its horizon test now uses the lowest terrain as the occluder. The returned selector has a `patchVisibility` for draw-time culling (`drawMarginRadians`, `patchOriginBodyM`); `CellPlanetMorphStreamingViewComponent` enables it with the opt-in `drawCulling` input.
- `TerrainMaterialTileRuntime` and `TerrainMaterialTileStream` accept an optional `maxInFlight` (1–8, default 1) so a provider backed by a worker pool can bake several material pages at once. Single-flight behaviour is unchanged by default, and results that finish after `invalidate()` are still discarded.
- Faster terrain sampling with unchanged output: `createPlanetSurfaceSampler` caches the merged 27-bucket neighbourhood of its ridge/summit/river point index and only evaluates the ice-shelf noise on ice cells, `sampleElevationSurfaceAtCell` runs its wedge search without per-wedge allocations, and `evaluateTerrainMaterial`/`terrainMaterialColorRgb` no longer allocate temporary arrays per call. Material tile baking in the cell planet demo is ~2–3× faster.
- `createPlanetSurfaceSampler` samples ridge, summit and river influence through a spatial index instead of scanning every path vertex per sample, and caches per-cell corner radii and feature frames. Output is unchanged; sampling is up to ~14× faster on worlds with dense ridge paths such as the cratered moon archetype.
- Updated `ng add` and `scene-page` generated styles to rely on the consumer's global `.flex-page` layout and the existing scene flex contract, with only relative host positioning for overlays.
- Added `ng generate triangular-engine:scene-page <name>` to create a reusable standalone scene page with separate template and styles. Lazy route insertion is opt-in with `--route` and `--route-path`.
- Moved Material Scene Tree inspection into the opt-in `triangular-engine/scene-tree` entry point. `provideSceneTree()` enables the existing `showSceneTree` UI flag; direct imports of `SceneTreeComponent` and the former `EngineFeaturesModule` must use the new subpath. Core Engine UI no longer imports Angular Material; CDK remains required by Portal Layout.
- Declared the core RxJS peer and corrected the dependency/install documentation, including production partial-compilation publishing guidance.
- `ng add` now maps engine textures and Draco decoder assets, and accepts `--physics=jolt` for the optional backend package and browser bundling configuration. Physics remains off by default; the sample scene contains no game-specific physics mechanics.
- `ng add --path=features/play/pages --route-path=play` supports scaffold-owned placement, inserts routes before wildcard fallbacks, and rejects conflicting routes. Repeated setup preserves user edits and existing asset mappings.

- Dev-mode late scene-write warning: with `syncChangeDetection:
  'perFrame'`, the engine runs one more change-detection pass after each
  render (option `warnLateSceneWrites`, default `isDevMode()`) and warns once
  per object when it moves an Object3D component's transform or visibility,
  which means the value was written after the sync and drawn a frame late.
  New `EngineService.framePhase` and `EngineFramePhase`.

- New frame phase `EngineService.lateUpdate$`, between `postTick$` and
  `beforeRender$`. `orbitControls`' follow and `directionalLight`'s
  `shadowFollow` moved there from `postTick$`, so they read positions after
  every `postTick$` subscriber, whatever the subscription order. The follow
  is now triggered by the phase alone (it also ran from a `combineLatest`
  whenever `isActive` or the controls changed).
- New engine option `syncChangeDetection: 'manual' | 'perFrame'`. With
  `'perFrame'` the engine runs `ApplicationRef.tick()` between `postTick$`
  and `lateUpdate$`, so signal-bound scene state lands in the frame being
  drawn. `EngineService.lastSyncMs` reports its cost. Default `'manual'` is
  unchanged behaviour.

- `enableTerrainMacroVariation` takes an optional `sceneToBodyMatrix` uniform,
  so the macro colour pattern stays fixed to the ground when a floating origin
  moves (or turns) the planet's group instead of sliding with the scene.

- The `triangular-engine` skill lists `postTick$` and `beforeRender$` and
  gains a "Frame order" note: when physics, follows and the render run, and
  why signal-placed objects are a frame behind Jolt bodies.

- Added Cascaded Shadow Maps (CSM) system in core `triangular-engine`:
  - Added `<csm>` (`CsmComponent`) wrapping Three.js's integrated `CSM` (`three/examples/jsm/csm/CSM.js`), partitioning view frustums into 1-4 depth cascades with razor-sharp contact shadows and deep horizon coverage.
  - Added `EngineCSM` preserving and composing with existing `material.onBeforeCompile` chains and providing safe reference counting across shared materials.
  - Added `calculateCsmAdaptiveRange` supporting altitude-adaptive planetary and orbit scaling with smooth fading into native day/night terminators.
  - Added `[csmReceiver]` (`CsmReceiverDirective`) enabling selective mesh opt-out and explicit registration.
  - Added live 3D visual frustum debugging via Three.js `CSMHelper` (`[debug]="true"`).
  - Integrated into `EngineLightModule` and exported directly through `EngineModule`.

- Added high-performance GPU-instanced 3D Particle & VFX System in core `triangular-engine`:
  - Added `<particleEmitter>` (`ParticleEmitterComponent`) rendering thousands of camera-facing billboard particles in a single draw call via `InstancedBufferGeometry` and an instanced quad shader.
  - Added built-in presets: `fire`, `smoke`, `sparks`, `explosion`, `magic`, `snow`, `rain`, and `custom`.
  - Added configurable particle physics: continuous rate, burst emission, velocity cone spread, gravity acceleration, damping, multi-stop color ramps, size/opacity curves, and angular spin.
  - Added `ParticleTextureUtil` generating procedural soft glow, spark star, ring shockwave, and cloud puff textures with zero external asset dependencies.
  - Added `VfxService` for spawning one-shot particle explosions, impact sparks, and visual bursts imperatively with automatic GPU buffer cleanup.
  - Added `EngineParticlesModule` integrated and exported through `EngineModule`.

- Added declarative 3D Spatial Audio and Audio Management system in core `triangular-engine`:
  - Added `<audioListener>` (`AudioListenerComponent`) wrapping `THREE.AudioListener` with reactive `masterVolume` binding and audio filter integration.
  - Added `<positionalAudio>` (`PositionalAudioComponent`) wrapping `THREE.PositionalAudio` with 3D spatial attenuation (`refDistance`, `maxDistance`, `rolloffFactor`, `distanceModel`), directional cone options, audio bus routing, and reactive playback lifecycle.
  - Added `<ambientAudio>` / `<audioSource>` (`AmbientAudioComponent`) wrapping `THREE.Audio` for 2D global background music, UI sound, and environmental ambiance.
  - Added `AudioService` managing audio mixing buses (`master`, `music`, `sfx`, `ambient`, `voice`, `ui`), bus volume/mute signals, non-blocking Web Audio autoplay unlock, buffer caching, and one-shot 2D/3D sound playback (`playOneShot`, `playPositionalOneShot`).
  - Added `loadAndCacheAudio` to `LoaderService` with audio asset caching.
  - Added `EngineAudioModule` exported directly through `EngineModule`.

- Added `TerrainMaterialTileRuntime` to share texture stream/GPU ownership,
  fallback visibility, invalidation, disposal and counters between terrain
  consumers, and `selectCellPlanetMaterialTiles` to share camera/frustum,
  horizon and morph-aware texture LOD selection. Documented the `terrain/core`
  worker import boundary required for packed Angular library consumers. The
  morph streaming demo now uses both APIs while retaining its own world sampler
  and worker.
- Added `colorStringToLinearRgb` to the worker-safe worldgen render core so game
  texture bakers can reuse the standard biome, temperature, moisture, elevation
  and plate ramps in linear RGBA tiles.
- Added `TerrainSurfaceComponent.selectionRevision` to rerun custom LOD selection
  without rebuilding unchanged resident meshes. Camera world transforms and
  projection changes now invalidate custom selection, including with `lodPosition`.
- Added configurable frustum/horizon refinement, terrain height bounds, and
  selection revision forwarding to `cellPlanetMorphStreamingView`. Fixed
  longitude-seam and polar horizon checks and conservative bounds across sphere,
  flat-map, and intermediate morph states. Horizon rejection only applies at morph 0.
- Added `createFrozenFrustumVisualizer` with an independent camera snapshot,
  shortened display distance, and explicit resource disposal. The streaming
  demo displays the camera used for its frozen terrain selection.

- Added a `visible` model to `Object3DComponent`, synchronized with the wrapped Three.js `Object3D.visible` property.

- Added `joltCylinderShape` and `joltCapsuleShape` (`[params]="[halfHeight, radius]"`,
  axis local Y). The Jolt skill already listed both, but neither existed.
- Added experimental camera-independent material tile selection, a bounded
  single-flight/LRU stream, sparse two-level texture-array mapping, and shared
  material lookup in `triangular-engine/terrain`. The morph demo now selects
  colour tiles independently of mesh LOD and exposes tile debug/queue counters.
  Filtered minification and smooth cross-LOD transitions remain unfinished.

- Moved browser image compression behind the opt-in
  `triangular-engine/image-compression` entry point so core engine consumers do
  not need to install `browser-image-compression`.
- Fixed `raycastOrbitControls` treating declarative camera/target changes as cursor
  zoom, which could displace bookmark cameras outside the map. Camera input changes
  now clear cached cursor, zoom distance and pending rotate handoff state.
- Added optional `triangular-engine/meshoptimizer` secondary entry point with
  indexed geometry simplification helpers backed by `meshoptimizer`.
- Added topology-aware sphere edge refinement through the optional
  `ITerrainSurfaceDomain.getPatchNeighbor()` hook, plus cached terrain-surface
  selection and edge-mask work for stationary cameras.
- Added bounded sphere quadtree selection through an optional `maxPatches`
  budget, refining the highest-error leaves first for predictable close-view
  work.
- Added optional `TerrainSurfaceComponent.batching`, which renders same-material
  resident surfaces through a shared Three.js `BatchedMesh`.

All notable changes to triangular-engine are documented here.

## [Unreleased]

- `triangular-engine/jolt`: keep activation/contact listeners alive until body cleanup and world destruction finish. Removing an active body can synchronously call its listener; freeing the wrapper first could hang teardown.
- `triangular-engine/lod-surface`: `<flatTerrain>` and `<planetTerrain>` no longer run two `renderer.compileAsync` calls at once. When two terrains rebuilt their meshes together (a quality change with a second terrain on the page) or one was rebuilt while another still compiled, WebGPURenderer's single precompile slot broke: the error went only to `engine.error$`, the renderer's call depth stayed raised, and the scene froze with nothing in the console. Compiles now queue per renderer, and a mesh replaced while it waits is skipped.

### Added

- `triangular-engine/characters`: `CAPSULE_CONCEPT_FIT_PRESETS`, three capsule heads fitted to concept art, now part of `ALL_CAPSULE_CHARACTER_PRESETS`.
- `triangular-engine/characters`: `gazeRestYaw` and `gazeRestPitch` on `CapsuleCharacterDNA` (resting gaze of both eyes); `gazeAsymmetryYaw` now accepts ±1.2 rad (was ±0.45).

- New secondary entry point `triangular-engine/planet-material` (Plan 050): the
  cell-planet surface as one TSL node material for `WebGPURenderer` (native
  WebGPU or `forceWebGL`). `PlanetSurfaceMaterial` runs a sphere/flat morph
  (equirectangular and Equal Earth, seam cull), an ordered surface-layer stack
  (`addSurfaceLayer`; stock `cellLookupLayer`, `streamedMaterialLayer`,
  `macroVariationLayer`), sun occluders (`addSunOcclusion`), an emissive stack
  (`addEmissive`) and replaceable lighting and atmosphere stages
  (`simpleDayNightLighting`, `sunVisibilityLighting`, `lightingTurn`). Also
  `planetOceanMaterial`, `planetBorderMaterial`, `planetMapBorderMaterial`, and
  example extensions (`roadLayer`, `moonEclipseOcclusion`,
  `nightLightsEmissive`). Demos: `/cell-planet-tsl`, `/planet-material-extensions`.
  The GLSL patches are unchanged. See `planet-material/README.md`.

- New secondary entry point `triangular-engine/atmosphere` (Plan 049):
  `PhysicalAtmosphereProfile` with `validateAtmosphereProfile`,
  `scaleAtmosphereProfile` (similarity scaling to any planet radius plus
  `thickness`, `reliefFit`, `hazeAtHorizon` and `nearHazeFadeM` knobs), the
  `earth`, `mars` and `none` presets (`createAtmospherePreset`), and a float64
  reference integrator (`integrateRadiance`, `sunTransmittance`,
  `computeMultiScattering`, `buildMultiScatteringTable`). Also CPU-baked lookup
  tables (`bakeAtmosphereLuts`: transmittance, multi-scatter, sky irradiance)
  and their TSL counterpart for `WebGPURenderer` (`AtmosphereGpuModel.march`),
  plus `AtmosphereBackdrop`, a full-screen sky and analytic-ground pass used by
  the `/atmosphere-lab` demo, and `AtmosphereSkyViewLut`, a cached sky-view table
  that turns the sky into one fetch per pixel. Above the air, the backdrop
  marches the planet at reduced resolution (`spaceScale`, pass the camera to
  `backdrop.update`). `PlanetAtmosphereBinding` fills `PlanetSurfaceMaterial`'s lighting and atmosphere stages (`lighting()`, `perspective()`, `sync`), and the backdrop takes a `frame` so a planet can sit anywhere; demo `/atmosphere-planet`. See `docs/atmosphere.md`.

- `PlanetAtmosphereBinding` accepts `aerialPerspective` (`true` or `AtmosphereAerialPerspectiveOptions`): `perspective()` then reads the haze from an `AtmosphereAerialPerspectiveLut` froxel table instead of marching a ray per fragment, and `binding.update(renderer)` re-renders the table when the camera, the sun or the profile moved. `AtmosphereGpuModel.march` and `traceRay` take `ignoreGround`. See `docs/atmosphere.md`.
- `AtmosphereMarchInput.unshadowed` and `AtmosphereMarchResult.radianceSun` / `radianceMulti`: the single-scattered sunlight can be marched without the planet's shadow and cut afterwards; the aerial-perspective table does this per pixel so the terminator stays sharp.
- `AtmosphereGpuModel.slab()` and `PlanetAtmosphereBinding.morph`: the haze on a flat map in closed form (a slab of air over the point's own plane), blended with the spherical haze by the morph, so a surface keeps its atmosphere while the planet unrolls.
- Atmosphere: `AtmosphereBackdrop.opacity` (fades the sky to space) and `sunVisibility` on both `AtmosphereBackdrop` and `PlanetAtmosphereBinding` (eclipse: scales haze, sky light, sky and sun disc).
- Atmosphere fixes: the sky-view lookup follows the sun's live azimuth without a re-render; the irradiance and multi-scatter tables are baked edge-aligned, so ground lookups read altitude 0 (not about 1 to 2 km up); `PlanetAtmosphereBinding.lighting()` scales direct and sky light by both the stage-3 `sunVisibility` and `binding.sunVisibility`; the backdrop skips an unchanged space pass; `perspective()` and `binding.update()` do no globe work once the map is flat (`morph >= 0.999`).
- Atmosphere: `PlanetAtmosphereBinding.skyAltitude` and `skyAnchorBody`, and `AtmosphereBackdrop.voidFade`. During a planet's morph the sky behind it follows the camera's own up (radial on the globe, the map's +Z when flat) and fades below the horizon; the terrain haze is unchanged.
- Cell planet: `CellPlanetMorphCameraRig` (`triangular-engine/worldgen/render`) keeps an orbit camera over the same ground, at the same height, angle and bearing, with its up set to the ground normal, while `morph` changes between the globe and the flat map.

- Added an Angular CLI `ng add triangular-engine` schematic that installs the engine and generates a starter scene with a lazy route. Declared the required Angular Forms, Angular Material, and `three-mesh-bvh` peers used by the package.

- `<terrainSurface>` and `<cellPlanetMorphStreamingView>` take
  `[castShadow]` and `[receiveShadow]` (both default `false`, as before),
  applied to every patch mesh and the batched mesh. A morphed cell planet
  can receive shadows; its shadow pass doesn't morph, so it shouldn't cast
  while morphed.
- `<joltPhysics [debugDrawTransform]>` (and `<joltDebugRenderer
  [drawTransform]>`, type `JoltDebugDrawTransform`): moves what the physics
  debug view draws to where the page draws it — e.g. onto a planet's flat
  map. Each shape moves whole by the transform at its origin, each line
  point by its own. Unset, nothing changes.

- `triangular-engine/worldgen/render` now exports `enablePlanetMorphLighting`
  (with `createPlanetMorphLightingUniforms`): applied after
  `enablePlanetMorphProjection`, it shades a morphed surface with its sphere
  normal turned by a `uMorphLightingTurn` matrix, so a flat map keeps its
  relief and day/night sides under a light turned the same way.

- `triangular-engine/terrain` now exports shared stylized material palette and
  procedural variation helpers (`terrainMaterialColorRgb`,
  `sampleTerrainMacroVariation`, and `applyTerrainMacroVariation`) so planar and
  spherical terrain adapters can use the same material rules.

- `triangular-engine/worldgen/render` now exports planar cell-picking helpers
  (`samplePlanarHeight`, `intersectPlanarHeightField`, `mapXZToPlanetDirection`,
  `mapPlanetDirectionToMapXZ`) that resolve a camera ray against a baked 2.5D height field
  back to a canonical graph cell.

- `triangular-engine/worldgen/render` now exports a fixed-resolution spherical geometry
  adapter (`buildPlanetGlobeGeometry`, `writePlanetGlobePositions`,
  `writePlanetGlobeNormals`) that samples the shared planet surface sampler per vertex and
  applies radial displacement. The `/cell-planet-globe` demo validates geography parity,
  height exaggeration and seabed relief; chunked LOD/streaming remains runbook 031.

- `IClipmapTerrainSceneHandle.setVisible()` now allows consumers to temporarily hide
  the clipmap meshes while displaying an alternate inspection surface.

- `buildPlanetSurfaceBake()` now accepts an optional projection direction adapter, allowing
  planar caches to use a map projection footprint while keeping the canonical surface sampler
  projection-independent.

- `createPlanetSurfaceSampler()` now preserves below-sea terrain elevations for bathymetry while
  keeping land river channels clamped to the shoreline datum.
- `createPlanetSurfaceSampler()` accepts generated feature data and reuses the authored
  `sampleVolcano()` cone/crater/rim/erosion shape inside each volcano's owning irregular cell. The
  optional detail is shared by planar bakes and spherical consumers; the existing cell-level
  feature elevation helper remains available for lower-resolution consumers.

- `triangular-engine/terrain` clipmap scenes now expose `setHeightSource()` so
  bounded texture-backed terrain can be regenerated and swapped without
  rebuilding the clipmap mesh set.

- `triangular-engine/terrain` clipmap LOD renderer now enforces an immutable horizontal
  mesh lattice (`seedWorldXZ`), eliminating triangle folding, wave-bridging slivers, and
  horizontal gaps. Boundary T-junctions are closed via exact linear height interpolation
  along coarse neighbor edges ($0.000000\,\text{m}$ mathematical match), with bilinear
  height morphing in the tile interior. Added `setDebugFlatTerrain()` and `setDebugViewMode()`
  to `IClipmapTerrainSceneHandle`.

- `triangular-engine/worldgen` now derives deterministic mountain ridge networks from
  elevation crest relief, continent-continent collision strength, and connected high cells.
  `IPlanetEcology` exposes `ridgePaths`, normalized `ridgePathStrength`, and isolated `ridgePeaks`;
  ridge paths include shared deterministic Voronoi-style corridor detail between cell-centre
  anchors and avoid river corridors when assembled through ecology. The worldgen map and
  `<planetView>` expose matching `showRidges` overlays.

- `triangular-engine/characters` now exports framework-free semantic facial channel contracts
  and serializable command types (`face-semantic-channels.ts`) and a 5-layer composition
  controller (`FacialAnimationController`). Features include:
  - Canonical semantic channels for brows (`brow.left.raise`, `brow.right.raise`, `brow.lower`),
    eyelids (`eye.blink.left`, `eye.blink.right`, `eye.squint`, `eye.wide`), mouth (`mouth.smile`,
    `mouth.frown`, `mouth.jawOpen`, `mouth.lipClose`, `mouth.round`, `mouth.widen`), and cheeks.
  - Expression presets (`happy`, `sad`, `angry`, `surprised`, `skeptical`, `fearful`, `disgusted`, `neutral`).
  - Physiological eye gaze limit clamping (yaw: ±30°, pitch: ±20°).
  - Layered multi-channel blending: smiling while speaking preserves smile corners; bilabial sounds
    (`M`, `B`, `P`) seal lips via `lipClose`; timed visemes decay smoothly back to rest.
  - Repeatable deterministic articulation fixture testing distinct silhouettes (`M`, `A`, `O`, `U`, `E`, `sil`).
  - Serializable `FaceCommand` interfaces for AI agent and script control.
- `triangular-engine/procedural` now builds an art-directed reference face (`buildReferenceFaceMesh`)
  with seated eyeball spheres that rotate on local pivots (guaranteed never to leave eye sockets),
  independent upper/lower eyelid morphs for left/right blinks, high-contrast expressive eyebrows
  with independent raise/lower, and fully articulated mouth morphs with zero tearing across extreme ranges.
- Upgraded the `/characters-lab` demo with a dedicated **Face Studio (Close-Up)** mode featuring
  three-point portrait lighting, front, 3/4, and profile camera framing presets, interactive gaze reticle,
  individual channel sliders, expression presets, instant viseme testing, and a combined performance example.
- `triangular-engine/characters/three` now exports `bindCharacterFace`, `CharacterFaceBinding`, and `normalizeMorphTargetName`:
  - Automatically inspects any loaded Three.js hierarchy (GLTF, GLB, VRM, procedural) for ARKit 52 morph targets.
  - Normalizes diverse naming schemes (canonical camelCase, `_L`/`_R` suffixes, namespace prefixes, and Oculus conventions) to the canonical ARKit standard.
  - Detects eye pivot groups (`grp_eyeLeft`, `eyeLeft`, etc.) to drive gaze orientation, and projects gaze angles to standard ARKit eye morphs (`eyeLookInLeft`, `eyeLookOutRight`, etc.).
  - Bundled Three.js reference model baseline (`facecap.glb`) with KTX2/Meshopt decoding in `/characters-lab`, establishing an authored ground truth alongside procedural generation.

- `triangular-engine/characters` now exports analytic two-bone reach IK
  (`solveTwoBoneIk`) over any parent→mid→end bone chain, with elbow pole
  control, out-of-range/folded clamping, and `reached`/`elbow`/`end` results.
  `character-vector` and `character-quaternion` gained the dot/cross/arithmetic
  and shortest-arc/Euler helpers that IK depends on, and
  `solveForwardKinematics` now also returns per-bone world orientations by name.

- `triangular-engine/characters` now ships facial emotion and speech primitives:
  the ARKit 52 blendshape vocabulary (with an Oculus/VRM name translation),
  a small emotion vocabulary with `sampleEmotion`/`blendBlendShapeWeights`, and
  `preProcessText`/`wordsToVisemes`/`sampleVisemeTrack`/`visemeToBlendShapes` for
  deterministic text → timed-viseme → blendshape lipsync that works with any TTS.
  `triangular-engine/characters/three` gained `applyPoseToSkeleton` to retarget a
  `RigPose` onto any `THREE.Skeleton` sharing the canonical VRM/Mixamo bone names.

- `triangular-engine/procedural` now builds a skinned humanoid body
  (`buildCharacterBodyMesh`) with configurable finger-count LODs and an
  ARKit-compatible face, plus `arkitToCharacterFace`/`applyCharacterFacePose` to
  drive its seven face morph targets from emotion/viseme blendshape weights. The
  `/characters-lab` demo now renders that body and exposes emotion and
  browser-TTS speech controls.

- `triangular-engine/characters/three` gained `retargetMixamoClip` (with the
  `MIXAMO_BONE_MAP` name table) to retarget a Mixamo-authored `AnimationClip`
  onto the canonical skeleton via three.js `SkeletonUtils.retargetClip`,
  reconciling Mixamo's T-pose with the rig's A-pose and folding the extra
  `Spine1`/`Spine2` segments into `chest`. It resolves both `mixamorig*` and
  bare Mixamo bone names and swaps every left/right pair to undo Mixamo's X
  mirror (its `Left*` bones sit on +X while the canonical rig's `left*` sit on
  −X), so retargeted clips no longer look cross-limbed.
  `HumanoidRigVisualization` also gained `setOverlayVisible` to hide the
  skeleton helper lines and joint spheres. The `/characters-lab` demo lets you
  pick a `.fbx` from disk and drive the procedural body with it.

- Redesigned the procedural planetary surface architecture for `triangular-engine/celestial`
  optimized for gameplay, base-building, and exploration:
  - Added `terrace-fractal-3d` (`ITerraceFractalTerrainGeneratorDef`) for stepped flat-topped tablelands and mesas.
  - Added `canyon-3d` (`ICanyonTerrainGeneratorDef`) for carved tectonic rifts and gorges with sheer drop walls and flat floors.
  - Added `dunes-3d` (`IDuneTerrainGeneratorDef`) for wind-swept ripple sand dune fields with asymmetric slip faces.
  - Added optional 3D domain warping (`IDomainWarpDef`) across fractal, ridged, and continental generators for organic coastlines, bays, straits, and archipelagos.
  - Rebuilt `HOME_PLANET` with a 6-tier biome hierarchy (`lowland-meadows`, `rolling-hills`, `alpine-ridges`, `tableland-plateaus`, `desert-dunes`, `rift-canyons`), removing chaotic global macro noise to guarantee flat buildable meadow expanses (<1-2° slope) for bases and runways while preserving 70% Earth-like ocean coverage.
  - Updated deterministic coastal launch pad and runway placement (`HOME_BASE_COASTAL_ACCESS`, `HOME_PAD`, `HOME_RUNWAY`) on a flat coastal meadow site.

- `<scene>` now accepts a `[wireframe]` boolean input. When enabled, every mesh
  and line in the scene renders with a wireframe material for debugging; original
  materials are restored when set back to `false`, and objects added while
  enabled are picked up automatically. Points and sprites are skipped because
  they require their own material types.
- `<scene>` also accepts `[wireframeMode]` (`'uniform' | 'name-hash'`, default
  `'uniform'`) to choose the wireframe coloring: a single shared green material,
  or a deterministic color hashed per object from its `name` (or `uuid`) with one
  cached wireframe material per color.
- Added `triangular-engine/celestial` secondary entry point: Dependency-free astrodynamics,
  64-bit Keplerian orbit propagation, ephemerides, gravity and atmospheric drag models,
  stock celestial bodies (`HOME_PLANET`, `EARTH`, `MARS`, `MOON`, `SUN`), and procedural
  surface definitions.
- Added CDLOD (Continuous Distance-Dependent Level of Detail) planetary terrain rendering
  to `triangular-engine/terrain`:
  - `CdlodPlanetComponent` (`<cdlodPlanet>`): Declarative Angular planetary renderer with GPU
    vertex geomorphing, feature-adaptive relief decimation, and multi-threaded Web Workers.
  - `selectCdlodPatches`: Quadtree selection algorithm with screen-space error thresholding,
    horizon culling, view frustum culling, and 2:1 quadtree level balancing.
  - `generateCdlodPatchRawBuffers` / `generateCdlodOceanPatchRawBuffers`: High-speed typed array
    buffer generation with transferable 0-copy ArrayBuffers.
  - `CdlodWorkerPool` and `handleCdlodWorkerMessage`: Background Web Worker thread pooling for terrain
    and ocean mesh synthesis.
  - Motion look-ahead (`CdlodMotionLookAhead`, `resolveMotionLookAhead`) with linear hypersonic
    and curved Keplerian orbital velocity prediction.
  - Custom terrain and ocean shader materials (`createCdlodTerrainMaterial`, `createOceanMaterial`)
    with slope-based cliff strata and logarithmic depth buffer support.
  - Added interactive `/cdlod-planet-lab` demo in `demo-app`.
- Added deterministic consumer-provided perch selection and a tested planetary
  animal-group interaction path from reconstruction through aircraft fleeing to
  bounded landing.
- Added a step-driven deterministic navigation-avoidance scenario API and a
  headed navigation-lab viewer that uses the same core as tests and scripts.
- Navigation avoidance scenario snapshots now expose shared walkable geometry;
  the staged opposing fixture respects agent radius, returns through an
  authored safe bay route, and has per-step wall-crossing and unexpected-stop
  assertions.
- `<joltPhysics>` now emits `(physicsFaulted)` when a Jolt world step (or a
  subscriber throw during its `tick$`/`postTick$` phases) is caught, and it
  reports the fault through `EngineService.error$`. A `step` fault means the
  WASM heap is in an undefined state, so the component stops stepping that
  world — the render loop survives and degrades to "no physics" instead of
  freezing the page. Because the guard stops re-entering the corrupted heap,
  after a `step` fault the component also stops reading body transforms into
  the render loop. This is defensive only: a trap crushed inside Jolt workers
  can still hard-freeze the page (see the Jolt skill), so the symptom to watch
  is whether a page fault message is followed by a freeze.
- `<joltPhysics>` now accepts `[maxWorkerThreads]` (default `4`): the worker
  thread count passed to Jolt's `JoltSettings` at world creation (`0` =
  single-threaded stepping). Read once at init, so switch/restart the world to
  apply it. Default `4` preserves prior behavior.
- `triangular-engine/navigation` provides framework-free, serializable navigation
  data and query contracts, deterministic bounded-work request scheduling, and
  synthetic benchmark fixtures. It now also exports the explicit Y-up/X-Z
  coordinate contract and validation helpers, plus a deterministic local
  heightfield-grid A\* planner with slope, clearance, and expansion-budget
  limits. Grid change sets now advance immutable snapshots and provide
  per-cell route dependency validation for local invalidation. A deterministic
  benchmark harness covers 1, 100, and 1,000-agent scenarios and reports
  expanded work and timing without asserting universal limits. The entry point
  also includes route simplification, shared-destination goal fields, a
  deterministic region/portal graph planner, and dependency-aware route
  caching for the first RTS-scale routing slice.
  It now also includes the first local-avoidance baseline: a deterministic
  uniform spatial index and bounded separation steering for ground agents and
  circular obstacles. This is an experiment, not a collision guarantee or an
  ORCA implementation.
  It also exports a bounded velocity-obstacle-style candidate sampler and
  configurable yielding/stuck/local-replan/global-replan state classification
  for M4 comparison work.
  Reproducible 1/100/1,000-agent avoidance benchmark fixtures are also
  available for hardware-specific measurements.
- The navigation entry point now exports a framework-free recovery strategy
  contract and deterministic queue/yield baseline for congestion handling.
- The navigation entry point now exports a bounded decentralised encounter
  resolver with deterministic right-of-way, transferable priority, expiring
  retreat signals, and explicit blocked outcomes.
- The navigation entry point now exports a compact deterministic avoidance
  scenario harness for headless baseline/priority-yield comparisons, including
  stationary, oscillation, overlap, and blocked-outcome metrics.
- `getCompoundSubShapeUserData(shape, subShapeId)` (`triangular-engine/jolt`) —
  resolves a compound shape's per-child `AddShapeShape` userData from a
  contact's `SubShapeID`. `Shape.GetSubShapeUserData` always returns 0 in this
  binding, even after casting to `CompoundShape`; this decodes the child
  index from the ID directly instead. See the Jolt skill's "Compound sub-shape
  user data always reads as 0" troubleshooting entry.
- `triangular-engine/animals` now provides lightweight deterministic flock
  steering controls (`travelDirection`, neighbour range, turn rate, and steering
  acceleration) plus `presentInterpolatedFlock()` for smooth renderer-only
  snapshots and a bounded banking hint.
- `triangular-engine/animals` now exports stable planetary group identity
  contracts and `sampleAnimalGroupTimeline()` for bounded direct sampling of
  one authored group cycle at arbitrary universal time without tick replay.
- `triangular-engine/animals` now exports `materializeAnimalGroup()` to derive
  stable nearby flock members from an arbitrary-time aggregate snapshot. Flock
  materialization also respects its configured horizontal travel direction.
- `triangular-engine/animals` now exports `handoffAnimalGroupResidency()` to
  distinguish aggregate-only, nearby materialized, interacting, and explicitly
  tracked groups while preserving deterministic unload/reload behavior.
- `triangular-engine/spline` secondary entry point (Phase 0A — core geometry
  only). Open/closed splines with linear and cubic Bezier evaluation,
  adaptive arc-length sampling, a brute-force `closestPoint` reference
  solver, and schema-versioned JSON serialization. See
  `docs/runbook/008_spline_sublibrary.md` for the phased plan; surface
  binding, masks, rendering, and editing land in later phases.

### Changed (BREAKING CHANGES)

- Jolt component selectors renamed kebab-case → camelCase to match the engine
  convention: `jolt-physics`→`joltPhysics`, `jolt-rigid-body`→`joltRigidBody`,
  `jolt-box-shape`→`joltBoxShape`, `jolt-sphere-shape`→`joltSphereShape`,
  `jolt-hull-shape`→`joltHullShape`, `jolt-mesh-shape`→`joltMeshShape`,
  `jolt-height-field-shape`→`joltHeightFieldShape`, `jolt-soft-body`→`joltSoftBody`,
  `jolt-constraint`→`joltConstraint`, `jolt-fixed-constraint`→`joltFixedConstraint`,
  `jolt-hinge-constraint`→`joltHingeConstraint`, `jolt-debug-renderer`→`joltDebugRenderer`,
  `jolt-vehicle-constraint`→`joltVehicleConstraint`, `jolt-vehicle-wheel`→`joltVehicleWheel`,
  `jolt-tracked-vehicle`→`joltTrackedVehicle`, `jolt-tracked-wheel`→`joltTrackedWheel`,
  `jolt-wheeled-vehicle`→`joltWheeledVehicle`, `jolt-wheeled-wheel`→`joltWheeledWheel`,
  and `jolt-leg`→`joltLeg`.

## [0.1.0-alpha.1] - 2026-07-12

### Added

- Dynamic layout areas/HUD overlay management utilizing TemplatePortals (`@angular/cdk/portal`).
- `EnginePortalService`, `EnginePortalDirective` (`[enginePortal]`), and `EnginePortalOutletComponent` (`engine-portal-outlet`).

### Removed (BREAKING CHANGES)

- Removed `EngineSlotDirective` (`[engineSlot]`). UI placement is now managed via `enginePortal` directives rather than custom static slots.

## [0.0.14] - 2026-05-16

### Added

- `planeGeometry` `[orientation]` input: `vertical` (default), `horizontal`, `billboard` (no geom rotation; pair with `<billboard>`)

### Fixed

- `planeGeometry` `[horizontal]` no longer rotates every plane on every effect run (only when orientation is `horizontal`)

### Deprecated

- `planeGeometry` `[horizontal]` — use `[orientation]="'horizontal'"`

## [0.0.13] - 2026-05-16

### Added

- Optional `triangular-engine/pmndrs` entry point with `billboard` and `sparkles` components wrapping `@pmndrs/vanilla`
- `PmndrsModule` for batch imports

## [0.0.12] - 2025-03-07

### Added

- feat: add triangular-engine skill definition with installation, core patterns, and component reference
- npm package updates & angular minor version updates

```
    "three": "0.183.2",
    "three-mesh-bvh": "^0.9.9",
```

## [0.0.11] - 2025-03-07

Initial changelog. See git history for changes prior to this version.

# Unreleased

- Added framework-free spline editor helpers for axis-constrained point movement and reusable undo/redo keyboard handling.
- Increased navigation retreat defaults to 6 cells initially, up to 9 after
  repeated recovery attempts. Active retreat signals remain repeatable on
  re-evaluation until expiry; the existing 64-hop propagation default is
  unchanged.

# Unreleased

- Water rendering now retains near-camera CDLOD while selecting a second pooled
  tile grid from the camera frustum/look direction, with a seamless spherical
  far-water handoff and mutable-centre support for floating-origin scenes.
- `<waterSurface>` can use an authoritative `timeSeconds` clock and opt out of
  `WaterService` registration when simulation already owns the water body.
