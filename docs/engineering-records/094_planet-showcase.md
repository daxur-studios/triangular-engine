---
type: EngineeringRecord
title: "Planet Showcase"
description: "Dated decisions, findings and evidence for Planet Showcase."
timestamp: 2026-12-11T00:00:00Z
tags: [engineering-records]
record_id: er-094
scope_history_schema: 1
plans:
  - /docs/plans/094_planet-showcase.md
performance: []
---

# Engineering Record 094: Planet Showcase

Plan: [PLAN-094](/docs/plans/094_planet-showcase.md).

## 2026-12-11 — Starting

**Goal.** Make one inhabited Voronoi planet convincing at multiple scales.

**Open decisions and assumptions.** See the current scoped review in [the plan](/docs/plans/094_planet-showcase.md).

**Checks.** Record commands and observable outcomes. Keep functional, performance and human visual evidence distinct.

## History

### 2026-12-11

- **[decision]** Build one continuous globe-to-shore scene. Use earlier experiments as optional references. Start a fresh settlement layout when geography is convincing.
- **[finding]** The [Planet Scene page](../../projects/demo-app/src/app/pages/planet-scene/planet-scene-page.component.ts) provides the first comparison. The [river graph](../../projects/triangular-engine/worldgen/core/rivers.ts) gives drainage and width information. Neither establishes combined visual quality or cost.
- **[question]** Can a fresh water material improve the bay from regional altitude and the moving shoreline up close within the combined frame budget? No implementation or timings yet.

- **[verification]** Records check reported no issues for 094. Existing errors in 081, 087 and 088 keep the workspace check red.

- **[implementation]** [Caldera Bay](../../projects/demo-app/src/app/pages/planet-showcase/planet-showcase.component.ts) at /planet-showcase uses seed 3 and four fixed poses. The +Z face receives an authored stamp after the worker bake. The surface layer recolours that region by elevation. The two arms are sea-level channels. Ownership, drainage, terrain picking and simulation have not been reconciled with the stamp.
- **[verification]** Daxur build passed. Headless Chrome WebGPU followed the catalogue route check with four pose checks and Off, Existing and Fresh switches. Local captures in artifacts/094. Fresh distinguishes the shelf and island. Existing uses the sphere wave rig with its unrelated island effects disabled. The fresh flat surface changes geometry cost too. Keep both for review. The distant right edge shows a polygon seam and the upper channel cuts sharply into the cone.
- **[measurement]** Exclusive headless Chrome WebGPU, NVIDIA Ampere, 1920 × 1080, DPR 1, fixed Bay, 1.5 s settle then 180 animation frame intervals per mode, repeated three times. Median 6.1 ms throughout. P95 in ms Off 6.1/6.1/6.1, Existing 6.2/6.2/6.1, Fresh 6.1/6.2/6.1. Refresh-limited. No GPU delta, transition or combined performance claim.

### 2026-12-11 · Tidal valley and crater

- Added an 18-second Descend route through Globe, Bay, Mouth and Shore, plus Fork and Crater inspection views. The first fork view exposed a cross-valley discontinuity where a second infinite channel switched on. Both channels now use distances to finite segments with a common junction.
- Sampled the authored height function at 100 m intervals. At y = 60 km there are two wet spans, about 2.6 and 2.8 km across. At y = 15 km the single span is 7.7 km. At y = 64 km the crater floor at x = -53 km is 6203 m high, versus 12654 and 12141 m on the rim 7 km either side.
- This is a visual tidal inlet. It still needs drainage-driven paths, shared cell ownership and validation of baked detail at low altitude. The angular edge beyond the bay remains open.

### 2026-12-12 · Estuary colour

- Fresh uses a two-channel +Z texture for depth and river influence. Ground reads the same river influence in every water mode. The second byte costs about 1 MiB at 1025², plus a terrain texture sample. The previous frame measurements predate this change.
- Applied continuous bank variation before carving the bed. Local CPU sampling of the stamp on an equal-angle 1025² test grid found two three-sample channels on row 577 and one eight-sample mouth on row 528. Offshore row 450 had zero river influence across the central 109 samples. This checks the stamp, not the engine mesh or GPU rendering. Upper reaches are only a few samples wide, so inspect for pinching during descent.

### 2026-12-12 · Bay forest

The Forests toggle hides the same deterministic tree batches in place. Filtered baked elevation excludes water and high slopes by height. Within 32 km of a batch centre the crowns gain detail and trunks. The trees are exaggerated for map readability. The Shore view exposes missing contact shade and the Globe view still draws tiny geometry.

Exclusive headless Chrome WebGPU at 1920×1080, Fresh water, 700 ms settle then 200 rAF intervals per window, on/off/off/on per view. Mean of two window medians of the engine GPU readout in ms (off → on): Globe 1.45 → 1.70, Bay 1.80 → 2.00, Mouth 1.35 → 1.55, Fork 1.40 → 1.50, Shore 1.35 → 1.45. Readout rounded to tenths, small differences are approximate. Median rAF 6.1 ms throughout, p95 6.1–6.2. Excludes initial generation and transitions. Local evidence in artifacts/094/trees.cjs and trees-*.jpg.

### 2026-12-12 · Canopy and contact shade

A 2048² mipmapped R8 map records soft footprints at tree bases and offsets toward the shadow side. Beyond 260 km from each batch centre only terrain shading remains. The switch still samples the map in both states. The mesh cutoff is discrete.

Exclusive 1080p Chrome WebGPU run, Fresh water, 200 frames per window, on/off/off/on. Median GPU readings averaged across the two windows per state (ms off → on) were Globe 1.30 → 1.30, Bay 1.80 → 1.85, Mouth 1.35 → 1.50, Fork 1.35 → 1.55, Shore 1.40 → 1.40. Readings rounded to tenths before averaging. Median frame intervals remained 6.1 ms. Local captures in artifacts/094/canopy-*.jpg. No startup or continuous descent measurement.

## Scope history

### Harbour trial

Port and Quay frame one authored waterfront on the baked face. Seeded parcels share instanced boxes and cylinders. Trim hides beyond 55 km. Town toggles rendering only, leaving the same forest clearing and allocation in both runs.

Local 1080p Chrome WebGPU comparison (artifacts/094/port.cjs), 200 frames each on/off/off/on. Median frame interval stayed at 6.1 ms. GPU medians off to on in ms were Port 1.7 to 1.7, Quay 1.4 to 1.4–1.5, Mouth 1.5–1.6 to 1.6, Bay 2.1 to 2.1. Single settlement only. The distant town needs a broader road network and ground treatment before testing distribution across cells.

### Regional crossing

The farm lane continues to an authored cable-stayed crossing and a village loop. The road centreline also guides tree clearance. One instanced box batch holds the extension. Region, Bridge and Village presets show the result. This tests one route, without automatic routing or cell ownership.

Local artifacts/094/crossing.cjs ran Chrome WebGPU at 1080p, 200 frames each on/off/off/on with fixed clearing. Median GPU ms in that order: Region 1.8 throughout, Bridge 1.5 throughout, Village 2.0/1.2/1.2/1.2. Median frame intervals around 12.5 ms. Earlier village outlier 3.4 ms. No consistent slowdown established. Startup and planet-scale cost remain unmeasured.

### Urban ground and contact shading

A local 2048 × 1024 RG8 atlas stores paved yards, worn shoulders and soft foundation darkening in projected metres. One terrain sample, about 5.33 MiB with mipmaps. Static shade, no sun tracking. Town hides both channels.

Local prior.cjs and yards.cjs in artifacts/094 measured separate builds under exclusive Chrome WebGPU at 1080p, two 200-frame windows per view per build. Both runs gave median GPU times of Port 1.7, Quay 1.5, Village 1.2 and Region 1.8 ms, refresh limited at 6.1 ms. Engine frame time varied (Quay medians rose from 1.56–1.71 to 2.28–2.91 ms). No startup or many-town benchmark.

### Urban planting

Three planted blocks with paths, less paving inland, varied setbacks and garden trees in vacant lots. The promenade replaces the centre pier. One instanced crown batch shares the Town toggle and existing ground shadow atlas. Converting residential blocks to parks changed the seeded downstream building layout.

Local parks.cjs at 1080p held 6.1 ms median frame intervals but GPU readings varied from 1.9 to 4.7 ms across windows. Same-session crowns.cjs on/off/off/on, 200 frames per window, measured identical GPU median ranges with crowns visible and hidden (Port 1.7–1.8, Quay 1.5, Village 1.2, Region 1.8 ms) at roughly 12.5 ms intervals. Trunks, shade and paths stayed enabled. Whole-pass cost unresolved.

### Sky comparison

Sky switches the existing drifting cloud shell at 11.5 km and a sun-tinted atmospheric rim together. Base atmosphere lighting stays fixed. Thin clouds can still cross the port. No cloud shadows or volumetric fly-through.

Local air.cjs, exclusive Chrome WebGPU 1920×1080, on/off/off/on at 200 frames per window. Median GPU ms off → on: Globe 1.4–1.5 → 1.9, Bay 2.0 → 3.1, Mouth 1.5 → 2.4, Region 1.7 → 2.9–3.0, Port 1.7 → 1.8. Median frame interval 6.1 ms throughout. Profile cloud shading separately before adding shadows.

### Coastal relief

The showcase adds coves, island irregularity and folded uplands during the +Z bake. A smooth exclusion around the transport corridor preserved 5,671 sampled heights exactly. The ground shader reuses existing noise for wet sand, stone and reed transitions. The long ridges still look regular at Bay distance.

Local oldcoast.cjs and newcoast.cjs, exclusive Chrome WebGPU 1920×1080, Sky off, two 200-frame windows per view per build. Rounded GPU medians unchanged in ms (Bay 2.1, Region 1.8, Fork 1.5, Shore 1.4), median frame interval 6.1 ms. CPU samples varied between runs. Bake time unmeasured.

### Mountain groups

Twelve authored, warped summit footprints replace the periodic ridges. Slope and noisy elevation control granite, basalt and snow. All 6,327 corridor samples at 500 m spacing retained their heights. The summit layout still needs cell-driven placement.

Exclusive 1080p Chrome WebGPU with Sky off (local prepeak/postpeak, two 200-frame windows each) held the same rounded median GPU times in ms for Bay 2.0, Crater 1.5, Fork 1.6 and Region 1.8. Median interval 6.1 ms. First revised Bay window had 59.9 ms p95, then 6.2 ms. Independent repeatpeak windows gave 6.2 and 6.1 ms p95. Spike cause and bake cost unknown.

### Beyond the bay

Cells camera looks across the generated coast. Seed 3 biome colours are filtered from a 1024-wide cell atlas. The showcase smooths baked elevations with a 21-sample separable filter and displaced contours before stamping the bay, fading to unchanged cube edges. Ownership stays exact. Simulation heights can diverge. Short dotted offshore line still visible in Cells.

Exclusive 1080p Sky off, two windows of 200 frames each (rawcell / roundcell), median GPU ms Globe 1.5–1.6 to 1.3–1.8, Bay 2.0 to 1.9, Cells 2.4. Median interval 6.1 ms. Intermediate Bay 4.3 ms and higher final CPU readings warrant caution. Captures precede hoisting column offsets. Main-thread bake cost unmeasured.

### Global shelves and uplands

Fresh water samples a 3×2 equal-angle depth atlas with inset texel centres. Generated seabeds use a sevenfold colour gain fading into the deeper authored bay. RG8 costs about 10 MiB extra at 1025 samples per face. Ridges warp elevated terrain above 300 m before bay placement. Ice coverage and the short dotted offshore line remain visible.

Exclusive Chrome 1080p Sky off, two 200-frame windows per camera (ridges). Median GPU Globe 1.3–1.4 ms, Bay 1.8, Cells 1.7. Median interval 6.1 ms throughout. Separate runs cannot establish a speedup. Startup unmeasured. Synthetic atlas packing checked for 150 depth/channel pairs.

### Global canopy and snow

Display palette separates alpine grass from snow. The biome atlas alpha stores potential canopy, modulated by terrain noise and altitude. Generated forests remain shading only outside the bay. Latitude lowers the snowline.

1080p WebGPU, Sky off, seed 3. Median GPU readings in ms for Globe 1.4, Bay 1.9, Cells 4.2 (fresh repeat 4.1–4.2 across four windows). Earlier Cells baseline and initial palette pass both read 1.7. Frame intervals held at 6.1 ms. Cause unresolved. Local captures under artifacts/094/alpine-*.

## 2026-12-12 � Drainage and map diagnostics

The earlier palette comparison in the same Cells camera measured 2.0, 1.8, 4.4 and 2.5 ms GPU median in new/old/old/new order. Frame interval median held at 6.1 ms. The spike did not consistently follow the palette. Treat the capped frame rate as a presentation rate only. Measure GPU and CPU separately before allocating simulation time.

The initial generated rivers took straight shortcuts. The revised drainage bake accumulates contributing area on least-cost routes to water, with an uphill penalty and spatially varying travel cost. Midpoint curves share a downstream tangent and widen into the outlet. This changes the existing mask at bake time. It does not carve the bed, enforce monotonic water height, cross cube faces or replace the authored inlet. Synthetic tests in local artifacts/094/drain-test.cjs and outlets.cjs checked repeatability, clear edges, dry and submerged worlds, and connectivity through a winding valley. The connected channel reached row 225 of 256.

Borders uses the unwarped cell ID atlas to select the local Voronoi bisectors. The closest plane supplies a screen-space line in terrain albedo and Fresh water. A texel can choose the wrong owner near a triple junction. Existing comparison water has its own material. The preview drives the shared terrain, Fresh water and cloud morph. Globe-only town meshes, trees and atmospheric rim hide while flattening. Paving and canopy textures remain on the ground.

Keep the scene as the integration test. Surface detail should share one feature description for distance paint and near geometry. Keep bridge decks separate from ground paint. For clouds, compare the far shell against local volumes driven by the same coverage and sun. Validate direct shadows against actual relief because the earlier shadow spike used one metre of relief.

First captures showed spikes from derivatives across ID changes and dark patches from the cloud shell's globe lighting on the daylight map. The final pass differentiates the direction before projecting on the bisector. Coverage decreases during the morph and clouds switch off at the flat endpoint. Polar seas still have a conspicuous shallow band.

Final local bend-* captures, Chrome WebGPU 1920 � 1080, one 200-frame window per condition. With Sky off, median GPU ms without/with Borders measured Cells 1.8/2.1, Globe 1.4/1.6, halfway 1.4/1.6, Map 2.0/2.3 and Bay 2.0/2.2. Cells with Sky and no borders measured 2.8. Frame interval median 6.1 ms, p95 at most 6.2 ms. These are steady views without simulation. No isolated drainage startup timing or transition hitch profile.

### River valley pass

Valley frames a generated confluence. The bake propagates non-increasing bed targets downstream, takes the deepest overlapping cut per sample and rebuilds bounds once. Land stays above sea level. New bank colours share the original mask. Actual rasterized water is still terrain shading and can rise locally. Bright uniform banks and stepped small branches remain visible. Routing still stops at face edges.

Local before-* and final-river-* captures, 1080p WebGPU, Sky and Borders off, 200 frames each. Median GPU ms before/after Valley 1.3/1.4, Cells 1.8/1.8, Map 1.9/2.0. Frame intervals held at 6.1 ms median, p95 up to 6.2. CPU readings rose, most on Map (1.75 to 2.57 ms), across separate runs. Repeat before attributing a cost. No startup measurement. Ignore after-* captures made during reload.

The two drainage specs passed in a local TypeScript harness. The synthetic winding channel reached row 225 of 256 from the sea. The packed atlas and authored bay channel probes passed separately.

### Riverbank refinement

The generated river mask now falls off with squared distance and eases in with catchment growth. Darker wet vegetation and occasional stone replace the sand outline. Water has lower roughness. The Valley right tributary still shows steps at its tip. The synthetic flood probe reached row 224 of 256 at the nominal water threshold before shader noise. Both drainage specs passed in the local harness.

Local banks-* captures against final-river-*, same 1080p WebGPU settings with Sky and Borders off, 200 frames per pose. Median GPU ms before/after Valley 1.4/1.4, Cells 1.8/1.9, Map 2.0/2.0. Median and p95 frame interval both 6.1 ms in the new run. One run per version cannot distinguish 0.1 ms from measurement noise.

### Cloud shadows

Shadows samples the active shell at the sun crossing per vertex on terrain and Fresh water. Interpolation softens the result. The projection assumes sea level and shades the final surface colour before borders. Separate tree and building meshes and Existing water are unaffected. Sky off and full Map bypass sampling.

Local shade-* captures with shell time held at 120 s for repeatability. Chrome WebGPU 1080p, one 200-frame window each. Median reported GPU ms off/on Bay 3.2/3.4, Cells 2.8/3.4, Globe 1.9/2.4, Region 2.9/3.1. Median frame interval 6.1 ms and p95 at most 6.2 ms. Map 2.0 ms GPU. Checked strength on Map, halfway, returning to Bay and cycling Sky. No simulation or moving camera timing.

### Shallow cloud depth and dusk

Depth enables two low-frequency coverage samples either side of the original shell along the view ray. Fade them out in clear sky, at altitude and by morph 0.2. The globe keeps one layer and shadows still use its central coverage. The Dusk camera looks along the terminator with a warm limb. The effect remains flat edge-on and fades at crossing. Test bounded volumes only near the camera next.

Exclusive Chrome WebGPU 1920x1080, seed 3, 120 s cloud clock, shadows on, 200 frames per state. Median GPU ms off/on from artifacts/094/wisp.log were Bay 3.1/3.2, Region 2.7/2.8, Mouth 2.3/2.5, Globe 2.2/2.2, Dusk 2.6/2.8. Dusk p95 frame interval spiked to 66.6 ms once. Three more pairs in repeat.log all measured 6.2 ms p95 and 2.6-2.7/2.8 ms median GPU. Cause unresolved.

### Local cloud crossing

Volume fills the shell camera fade with ten samples through a spherical band 8.2 to 14.8 km above sea level, capped at 48 km range. Reuse the moving coverage from the shadow source and add stationary 3D erosion. Descend crosses the band above the bay. Skip the pass entirely on Map, during morph, with Sky off or above 23 km. The terrain is assumed below the base. No scene depth or full scattering. The first sphere grid added 1.1 to 1.6 ms at the three crossing views. Use a 144 by 81 screen grid instead, with some visible horizontal banding and soft edges.

Exclusive Chrome WebGPU 1920x1080, seed 3, clock 120 s, 200 frames per toggle (artifacts/094/grid.log). Median GPU ms off/on Above 2.5/2.6, Inside 1.5/1.7, Below 1.9/2.0, Port 2.0/2.1. Bay 3.8/3.6 with the pass culled indicates run variation. Map 2.0. The 361-frame vertical sweep had 6.1 ms median frame interval, 12.1 p95 and 24.2 max despite reported GPU median 2.3 ms and p95 2.8. Investigate pacing before signing off. Weights summed to one at seven checkpoints. Checked Sky and flight cancellation.

### Cloud shape and self-shadowing near the camera

Move the 3D billows with the weather, flatten the base and estimate light attenuation at 900 and 3100 m toward the sun. Eighteen evenly spaced samples per chord produced visible stripes (artifacts/094/billow-Inside-true.jpg). Fixed 750 m steps anchored to camera distance, clipped at both ends, removed the prominent stripes in this view. Stop below 1% transmission. The far shell and ground shadow still use the broad weather field. Above still looks misty.

Exclusive Chrome WebGPU 1920x1080 seed 3 clock 120 s, 200 frames per state (grid.log vs sunlit.log in artifacts/094). Median GPU ms old/new Inside 1.7/2.0, Above 2.6/2.8, Below 2.0/2.2, Port 2.1/2.1. Three paired 361-frame sweeps with Volume on/off had median GPU 2.8-2.9/2.4 ms and frame interval 6.1 ms median, p95 12.1-12.2/12.1 ms, worst 36.4/24.3 ms. Pacing still unresolved. Sky, morph shadow strength and flight cancellation passed.

## Distance-based cloud handoff

Use a 192 x 108 grid, 3.85 km billows and a narrower shell edge. Between 32 and 64 km along each ray the shell gains opacity as the march loses extinction. The original shell fade still protects the inside/outside crossing. Volume off or globe morph resets localVolumeRange to zero. The first sharper trial (crisp) showed obvious steps and fragmented wisps. The retained version (banked) still has soft edges and thin distant clouds near the horizon.

Exclusive Chrome WebGPU 1920x1080 seed 3 clock 120 s, 200 frames per pose, artifacts/094/entry.log vs banked.log. Median GPU ms Bay 3.3/3.3, 45 km 3.0/3.3, 24 km 2.5/2.9, 17 km 2.8/2.9, 11.5 km 2.0/2.3. Three 361-frame descents from 32 to 6 km gave median GPU 2.6-2.9 vs 2.9-3.0 ms. Median frame interval 6.1 ms both, worst 24.2 vs 30.4 ms. Cloud suite 43/43 isolated after a parallel WebGL bake timeout. Sky, shadow, map and flight control checks passed.

### Distant cloud thickness and horizon lighting

The showcase integrates 16 samples along shallow cloud-band crossings beyond 32 km on the flight grid. The shell gives way by ray angle and restores full coverage by 245 km altitude or when Volume is off. Heights shade the cloud base and crown separately, with local sun elevation for dusk and a warmer atmospheric rim. A below-band angular fade keeps distant weather off the foreground forest but can clear too much sky. It does not read terrain depth.

Local artifacts/094/rimold and rimsoft captures and logs, seed 3, clock 120 s, 1080p WebGPU, 200 frames per view. Median GPU ms before/after Bay 3.3/3.3, Globe 2.3/2.3, Dusk 2.3/2.8, 45 km 3.3/3.2, 24 km 2.8/2.9, 17 km 2.8/2.9, 11.5 km 2.3/2.3, 6 km 2.3/2.4, Map 2.3/2.4. Three 32 to 6 km descents held 6.1 ms median intervals, GPU 3.0-3.2 before and 3.2 after. Worst interval 12.1 before and 54.5 after, cause unknown. Investigate pacing and terrain depth before treating as production-ready.

## Terrain depth during descent

Testing the band entry depth (ridge) left a cloud across the volcano because the summit reaches inside the band. Project the opacity-weighted distance of the integrated cloud using the camera projection and test it against scene depth. Fade in the returning downward rays over 1.2 km below the base. One depth per grid vertex is approximate where mountains cut through multiple layers. A small hard edge remains on the high summit.

Local artifacts/094/rimsoft vs crest, 1080p WebGPU, fixed clock 120 s. Same median GPU ms at Bay 3.3, Globe 2.3, Dusk 2.8, 6 km 2.4. Short descents 3.2-3.3 ms vs prior 3.2. Shadow and flight control checks passed. Four longer 1441-frame descents in pacecheck (on/off/off/on) measured 3.1/2.7/2.7/3.2 ms median GPU, 6.1 ms median interval, p95 at most 6.2 ms. One interval above 15 ms (18.4). The prior 54.5 ms stall did not recur. No long task observed.

## 2026-12-12 - Future worlds

**[action]** Added Moon, Mars and Venus as follow-up candidates after the Earth-like showcase. Plan 049 already covers atmosphere profiles. The proposed order tests removing Earth-specific layers first, then adding dust, then dense clouds. Current acceptance scope is unchanged.

## 2026-12-12 - Earth adoption

**[finding]** The demo modifies baked heights after generation, including a fixed bay and drainage cuts. A consumer grading bases against generated elevation can disagree with the visible result. Keep the first trial opt-in and verify ground agreement before recommending adoption.

**[verification]** Cloud silhouette pass (crest to tower, seed 3, weather 120 s, 1080p Chrome WebGPU). Taller dense lobes, tighter opacity and distance haze. Close banks remain soft. Bay median GPU 3.3 ms both. Three volume descents 2.9/3.2/3.2 ms median GPU, p95 frame interval up to 6.2 ms, worst 12.2 ms. One 72.6 ms frame in volume-off control. Shadow and flight controls passed. No gameplay workload.

**[verification]** Generated Earth at /planet-showcase?seed=3, 17 and 42 (600 km radius). The default still includes Caldera Bay. Seeded runs skip bay terrain, drainage exclusion, shelf override, ground decals, town and forest meshes. Region now scores sunlit lowland river outlets across six faces because the old seed 3 camera landed over ocean. The generated globe fits in frame. Three drainage cases passed via the lightweight runner including the +Z centre regression. Live build passed. Browser checks in artifacts/094/earth.cjs and survey.cjs verified world selection and captured globe, region, half morph and map. River mouths still end abruptly and polar water shows cyan bands.

**[measurement]** Chrome WebGPU 1080p, fixed weather, 200 frames per view. Survey median GPU ms (globe / region / half / map) for seed 3 was 1.8 / 3.6 / 2.1 / 2.0, seed 17 was 4.7 / 5.7 / 1.8 / 5.9, seed 42 was 1.8 / 3.3 / 2.1 / 2.0. Median frame intervals ranged 6.1 to 12.6 ms and p95 reached 15 ms. Seed 17 map reported 2.0 ms GPU in the earlier run. Repeat before attributing cost to seeds. Navigation to ready took 11-13 s including page reload. No gameplay or collision workload. Still demo-only, with one radius and no agreement test between generated relief, graded ground and contacts.

**[verification]** Shared Earth terrain, 2026-12-12. Both routes consume shapeEarthTerrain from lod-surface/core. Start from a fresh sphere bake. Sculpt before drainage, grade after river cuts, rebuild selection bounds, and use the returned terrain for createTextureHeightSource and groundAt. Caldera Bay and its reserved drainage area stay in the demo. Source probes returned by the original worker still describe unshaped generation, so they cannot establish final ground agreement.

The local esbuild harness ran runBake with cellPlanetFor at k=9 for seed 3 (600 km) and 17 (300 km). Every 73rd texel across six faces gave 21,631 samples per world, including 262 and 243 bank samples (mask 51..179). Maximum absolute groundAt height difference from final texels was 0 m, with a broad +Z cap at 123 m. Four focused specs passed via the local harness, covering independent drainage, exclusions, repeatability, grading order, bounds and ground. The source bundle imported no Angular modules. No package build, GPU readback or collision contact measured.

A global grid cannot guarantee a small pad. At k=10, 600 km radius and equal-angle mapping, face-centre spacing is roughly 920 m. Preserve fine local edits in the renderer and collider after sampling the shaped surface. Test a pad centred between lattice points and compare contacts after a rebuild and origin shift. The grade callback is appropriate only for footprints resolved by the bake. Body transforms remain the caller's responsibility.

**[verification] 2026-12-13 - Local terrain grading.** Generated Earth > Base. Grade and Buildings switch independently. One 48 m radius tangent plane with a 52 m shoulder sits between four global texels. Ground queries include the grade after noise. Six focused checks passed in the local esbuild harness. At seeds 17, 3 and 42 the original 68 by 56 m survey had 8.42, 8.47 and 7.26 m of relief respectively. All 1,015 samples per seed were within 1 mm of the target plane after grading and after turning it off and on. In the close camera a solid slab was occluded at -5 cm and visible at +5 cm at all 832 interior samples per seed. Recounted the saved images with the tone-mapped pink colour after the initial magenta filter missed the positive control.

1080p WebGPU, 200 intervals per condition, 6.1-6.2 ms p95. Reported GPU medians 0.7 ms ungraded, 1.9-2.1 ms graded, 2.4-2.5 ms on re-enable. Short timing windows and material recompilation make the exact cost uncertain. Local evidence in artifacts/094 (surface and depth scripts, surface captures, probe PNGs). This tests one automatic site and a visual base. Physics contacts, origin shifts, saved placement, multiple pads and map representation remain open.

### 2026-12-13 - Camera-centred terrain rings

Opt in at /planet-showcase?terrain=clipmap. BayClipmap replaces only land selection inside the central +Z region below 0.35 radii altitude. A uniform level 3 cube supports snapped square rings, folded 2:1 edges, cached bounds in circular slots and narrower rings as the budget approaches 4096. The existing GPU instance pack, terrain material, atmosphere and independent water selector remain. This tests CPU selection, not GPU-driven streaming. The adapter allocates a second selector pool. Static height source only. The stock selector handles other regions, generated worlds, map morphs and orbit. Do not use ring slots as persistent physics addresses.

Replay with ae queue run --exclusive --label "triangular terrain clipmap replay" -- node tools/planet-clipmap-check.cjs on the live demo. WebGPU Chrome 1920x1080, 4 px target, clouds off. Two 480-frame routes after 90 warm-up frames each, tree/rings/rings/tree, one camera pose per frame. All samples classified noisy. Times below are medians in ms, with frame p95 in brackets.

| Route | Land selection + upload | Whole CPU | Whole GPU | Frame [p95] |
| --- | --- | --- | --- | --- |
| Coast tree | 1.3 / 1.4 | 4.6 / 5.5 | 1.73 / 1.70 | 6.4 [7.7] / 6.5 [11.6] |
| Coast rings | 0.3 / 0.2 | 4.2 / 4.7 | 1.62 / 1.64 | 6.1 [7.8] / 6.0 [7.3] |
| Climb tree | 1.4 / 1.1 | 6.2 / 4.8 | 2.14 / 2.36 | 6.9 [20.3] / 6.0 [7.6] |
| Climb rings | 0.2 / 0.2 | 3.6 / 4.5 | 2.17 / 2.28 | 6.0 [7.5] / 6.1 [7.5] |

Median drawn patches changed from 967-968 to 665 on the coast and 1126 to 672 on the climb. Different geometry distributions, not a matched triangle count. Similar stills at Quay, Crater and Bay (artifacts/094/terrain). Morph fallback passed. Three isolated specs exercised area, edge balance, cache reuse and raised ground. Further tests needed for motion shimmer, horizon fidelity, transitions across faces, real-scale landings and edit invalidation. Keep experimental.

**[verification] 2026-12-13 - cube crossings.** The optional land clipmap now unfolds rings onto neighbouring faces with per-face toroidal caches. Four isolated specs passed, including all 12 edges and 8 corners on 600 km and 6371 km spheres at 3 m. Shared demo compiled. Run ae queue run --exclusive --label "triangular terrain daylight replay" -- node tools/planet-clipmap-check.cjs seams. Seed 3, 600 km, Chrome WebGPU 1080p, clouds off, stock water selector. Two runs per mode per route, tree/rings/rings/tree, 90 warmup and 480 measured frames each. No fallback during motion. Morph reverted to stock and returned successfully.

| Route | Median land selection ms, tree to rings | Median GPU ms, tree to rings |
|---|---|---|
| Low water approach, 50-170 m | 1.1-1.3 to 0.3 | 1.79-1.80 to 1.71 |
| Edge (0.3,-1,1), 3500 m | 1.1-1.6 to 0.3 | 1.25-1.27 to 1.08 |
| Corner (-1,-1,-1), 3500 m | 1.1 to 0.3 | 1.26-1.27 to 1.12-1.13 |

All runs noisy, about 80 fps both ways. Frame p95 13.8-15 ms tree and 14-15 ms rings. Different patch counts. Local comparisons in artifacts/094/terrain/daylight. Low path hit its search limit at y=30 km over water. Still need a dry low pass, temporal quality checks and native morph. No physics integration.

**[verification]** Dry flight. Run tools/planet-clipmap-check.cjs dry then horizon (use the exclusive queue). Seed 3, clouds off, Chrome WebGPU 1080p, 90 warmup + 480 moving frames per pass, stock/clip/clip/stock. Median land selection and upload at 3/65/650 m above local ground went from 1.2-1.3/1.7-1.8/1.6-1.7 ms to 0.4 ms each. Whole GPU 1.76-1.79/1.65-1.67/1.43-1.46 to 1.77-1.79/1.88-1.90/1.61-1.62 ms. Noisy wall cadence shifted from ~80 to ~160 FPS mid-rim so no FPS claim. Freeze actual pose, use previous flight step for selection only at peak cache refill in each quarter of second clip pass. All 12 clip tile hashes changed and returned. No pixels with mean absolute RGB change >15/255 in 1200x720 crop, including level-camera recheck on foot and ridge. Sparse checks cannot rule out shimmer. Ridge and foreground lack surface detail in both modes. Local evidence artifacts/094/terrain/{valley,horizon}. Morph fallback passed.

## 2026-12-13 - One showcase, multiple scenarios

**[decision]** Use /planet-showcase for combined rendering and controlled comparisons. Caldera Bay has the authored harbour, roads, forests, water, cloud experiments, atmosphere, cell debug and morph slider. The same route with ?seed=3 uses the generated world, base and grading instead. It does not yet use the clipmap. Physics belongs in a separate consumer test. Keep specialist labs for authoring, diagnosis or otherwise uncovered tests. Before retiring an older route, map its unique checks and visual reference to a replacement and verify the replacement. No bulk deletion.

**[experiment]** The dev Tests link opens /planet-showcase?testSuite=bay-morph&testVersion=1. The public triangular-engine/testing runner drives the same controls as the user. Four cases run from Quay to the full map and back. Compare each selector with water, town and forest disabled and then enabled. Both keep ground shading and atmosphere, with clouds and cell lines off. The page hides 3D props above morph zero. The 0.5 ms median budget applies only to clipmap land selection and upload. Run ae queue run --exclusive --label "triangular bay morph comparison" -- node tools/planet-clipmap-check.cjs morph for timing and separate full-width stills. Earlier dry and seam replays still need the debug API. Future suites should hold flight, seed and resolution fixed and toggle one layer at a time, then replay the populated scene with weather on.

**[decision]** Opt-in clipmap now stays active through orbit and map projection. Disable the body's stretch metric on entry so the existing unbent camera drives selection and the engine suspends sphere-frustum rejection on bent terrain. Restore the metric on return to quadtree. Additional draw cost and polar detail need checking. No change to the water selector.

**[verification]** Final 1080p WebGPU headless replay: all four functional cases passed, no selector swaps or zero-draw frames. Terrain CPU median / p95 (ms) light scene 2.6 / 9.9 to 0.2 / 0.4, populated 2.8 / 11.9 to 0.1 / 0.3. Populated wall p95 26.2 to 15.4 ms. Noisy and power profile unverified, performance verdict inconclusive. Earlier GPU readback timeouts now invalidate timing separately and suppress that case's GPU median. Stock permits extra balancing splits (4101 peak), clipmap peaked at 3792. The initial 5% screenshot was blank in both modes despite positive draw counts. Eased camera retreat, turned earlier and checked centre brightness at 5/15/50/100 percent outside timing. All eight captures passed. Visible differences near the pole at mid-morph need review. Local evidence artifacts/094/terrain/morph/result.json and pair.jpg.

**[verification]** Generated Earth seed 3, Base with terrain=clipmap. GradeControl varies one tangent pad by +/-24 m or bypasses it within conservative fixed bounds. Structures follow the pad. Local soil replaces the false granite band. The clipmap samples altitude even at a fixed camera. Eight focused checks passed in local esbuild harnesses, engine build and demo compilation passed. Run ae queue run --exclusive --label "triangular earth grading" -- node tools/planet-grade-check.cjs. 1080p, clouds off, eight 480-frame continuous orbits. Ground centre error under 1 mm, no selector or mesh replacement or blank draws. Raised base returned visually after map. During edits median selector CPU was 0.4 ms clipmap vs 1.5 ms tree, median frame 6.0-6.1 vs 6.3-6.4 ms. Noisy, one 10.3 ms fixed-height clipmap median, GPU timestamp timeout during capture only. See artifacts/094/terrain/grade-bank/results.json. Single site, no collision refresh or persistent brush yet.

## 2026-12-14 · Picking up generated forests and settlements

**[decision]** Plan a generated valley comparison on the same page before expanding the whole planet. Keep the authored bay for visual regression. See [surface detail trial](../plans/094_planet-showcase.md#generated-surface-detail-trial). This is a proposed follow-up for life, settlements and combined. The original scope and hardware question remain open.

**[finding]** [Plan 063](../plans/063_planet_surface_detail_lod.md) already tested analytic distant trees, rocks, roofs and shadows. Its [low sun check](063_planet_surface_detail_lod.md) covers a detached shadow. The [showcase grove](../../projects/demo-app/src/app/pages/planet-showcase/forest.ts#L120) switches by batch distance. [Ground](../../projects/demo-app/src/app/pages/planet-showcase/ground.ts#L52) blends in canopy and samples paving and static shade. [CloudShade](../../projects/demo-app/src/app/pages/planet-showcase/cloud-shade.ts) samples the live shell but the ground multiplies that into base colour. [TerrainPlanetMaterial](../../projects/triangular-engine/lod-surface/terrain-planet-material.ts#L112) suppresses regular received shadows above zero morph. Test the lighting path explicitly.

**[verification]** Evaluated [computeScatterPixelFadeBand](../../projects/triangular-engine/scatter/core/scatter-fade-band.ts) in Node with pixelPerDistance = 2 × tan(30°) / viewport height and thresholds 12 and 4. For widths 0.1, 2, 8 and 24 m the 1080p intervals in metres rounded to one decimal are 7.8–23.4, 155.9–467.7, 623.5–1870.6 and 1870.6–5611.8. At 720p all distances scaled by two thirds. No scene or performance test in this planning pass.


### 2026-12-14 · First valley reference flight started

Owner requested the first generated valley, a zoom both ways and performance evidence. Keep it opt-in on seed 3, separate from the authored bay. Trial one dry graded patch, fixed sun and no clouds. Compare the same path on bare ground, surface marks, forced meshes and automatic detail before scaling.


### 2026-12-14 · First valley reference result

**Keep the visual comparison. Rework the texture cost before expanding it.** [Open the trial](http://triangular-demo.localhost:4200/planet-showcase?seed=3&detail=valley). Choose Village and switch Paint, Meshes and Auto at a fixed pose. From orbit descends from 1,440 km and climbs back to 7.2 km. Fly repeats the 7.2 km to 36 m round trip. The slider interrupts either flight. Distances are camera to aim point. The original seed and bay views remain available.

- The generated sunlit dry site is 211.19 m above sea level at direction (-0.8566935, 0.1540711, 0.4922787). Search compares relief, nearby river coverage and sun. It rejects wet neighbourhoods. One 118 m grade and a 100 m shoulder support the prototype. No crossing, routing, cell ownership, general lot solver or multi-tile paging yet.
- Seed 3 provides 773 features, including 15 houses and a hall. [Layout](../../projects/demo-app/src/app/pages/planet-showcase/valley-layout.ts), [ground paint](../../projects/demo-app/src/app/pages/planet-showcase/valley-floor.ts) and [instances](../../projects/demo-app/src/app/pages/planet-showcase/valley.ts) share one tangent frame. Six size classes use the drawing height and projection to hand off at 12 to 4 pixels. Mesh coverage uses screen dithering. A separate filtered mark per class loses opacity below two pixels. Contact and approximate sun shadows are painted once, so some small shadow flecks can remain. The grouped approximation uses distance to the patch centre, which is weakest near individual pebbles. The street and fields stay in the base layer.
- Initial captures revealed props over blue while the terrain compiled. Selected leaves alone were insufficient. Now wait for the graded mesh group to become visible before entering the valley. Capture checks the ground pixels too. A shared functional attempt saw a timestamp timeout. The final threshold check and separate measured runs completed without errors. First tests used the wrong include and found zero specs. The corrected filter ran all four successfully. The shared demo compiled and the library build passed.
- Visually checked the fixed views, several handoffs and sampled flight frames. A sparser woodland edge and finer meadow variations replaced an obvious circular stand on blank sand. There is still a visible limit to the detailed area, flat painted tree crowns, stipple in partial coverage and simple roof and shadow shapes. Keep this as a visual experiment pending owner review.

#### Repeated comparison

Headless Chrome 158 on WebGPU, RTX 3080 Laptop, 1920 × 1080 at 1×. GPU idle reading before launch 0%. Seed 3, standard selector, fresh water, atmosphere, no clouds, fixed sun, 44° vertical field. The benchmark excludes the orbital intro and recording. Each window warms up for 80 frames, then runs the same 360 camera samples up and down the local zoom range. Three passes per setting. Bare runs on a separate load with the same grade and no valley shader or instances. The interactive Terrain toggle hides detail but retains the shader. Other modes rotate order. Meshes retains road, fields and shadows. Median of pass medians, range of pass p95s and maximum observed render completion gap in ms.

| Mode | Frame median | Frame p95 | Worst gap | CPU median | GPU median | Draws at 7.2 km | Active parts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bare terrain | 6.1 | 6.8 | 8.1 | 2.2 | 0.926 | 4 | 0 |
| Painted only | 6.1 | 6.4–6.6 | 8.0 | 2.1 | 1.364 | 4 | 0 |
| Forced meshes | 6.0 | 6.6–7.0 | 8.8 | 2.3 | 1.459 | 17 | 1,889 |
| Automatic | 6.1 | 6.6–6.9 | 8.1 | 2.1 | 1.447 | 4 | 0–1,889 |

All 12 GPU timer self-tests passed. All windows were flagged noisy for CPU spread, with no invalid reasons. Use these as headless observations only. The 16.7 ms proposal held here. A 0.012 ms difference between automatic and forced mesh medians is too small for a speed claim. The switch saves distant draw calls. The shared detail shader costs more than drawing this one small village. Test cheaper sampling outside the patch and packing masks before duplicating it.

The detailed load spent 9.03 s on world bake, shaping and floor setup (8.18 s bare). Separately, site search took 28.5 ms, layout 1.0 ms, tile drawing 18.6 ms, instance construction 4.1 ms and texture submission 5.8 ms. These are single startup CPU observations, excluding GPU completion and cold pipeline compilation. Estimated RGBA8 mip storage is 29.33 MiB for one 2048² base and six 512² masks plus 140 KiB of matrix and colour buffers. Canvas backings, geometry and driver overhead are extra. No eviction or memory plateau test yet.

Repeat from the workspace root, one job at a time. Raw results and stills stay under `artifacts/094/valley/`. The video recipe uses local narration.

```powershell
ae queue run --parallel --short --label "triangular valley specs" '--' node node_modules/@angular/cli/bin/ng.js test demo-app --watch=false --browsers=ChromeHeadless --include=**/valley.spec.ts
ae queue run --parallel --short --gpu --label "triangular valley smoke" '--' node tools/valley-check.cjs --thresholds
ae queue run --exclusive --label "triangular valley comparison" '--' node tools/valley-check.cjs --measure
ae queue run --exclusive --label "triangular valley flight" '--' node node_modules/@daxur-studios/stop-motion-ui/bin/stop-motion-ui.mjs run tools/scene-tests/valley.video.mjs --codec h264 --out artifacts/videos/valley --json
```

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
