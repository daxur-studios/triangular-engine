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

### 2026-12-15 · Miniature scale

The owner's review found the first village too small. [Miniature](http://triangular-demo.localhost:4200/planet-showcase?seed=3&detail=valley) now opens at Village. [Original scale](http://triangular-demo.localhost:4200/planet-showcase?seed=3&detail=valley&scale=real) remains available. The ordinary generated planet and authored bay retain their own routes. Compare the two at the identical globe camera before judging apparent size.

- Kept the 600 km radius and seed 3 site. Each miniature layout unit spans 512 scene metres. Mesh scale, grade, texture coordinates, painted shadows, camera framing and distance thresholds follow that convention. Nine broader houses, one double-size hall, wider lane and fewer, larger trees. The nominal wooded area spans roughly 9% of planet diameter. It is an art test. A render metre says nothing about travel cost.
- Shortened the automatic path to about 31× from globe to closest view. Use Region for context and Village to inspect spacing. At 720p the hall keeps full coverage from orbit, while small trees use paint. With the flight's closest pose even the smallest pebbles stay painted at 720p. There are 312 logical features and 852 instanced parts. Automatic drew 690 parts close and 476 at globe distance in the 720p browser check.
- Six colocated specs passed, including road and lot clearance on 3, 17 and 42 and return to the orbital thresholds. Shared build passed. Checked the 720p route and handoff captures on seed 3. The first render showed a pale rim because a wide tangent surface crossed mountain colour thresholds. Preserve the area's lowland tint across that shoulder. Raised the camera target to keep the spire in frame.
- The first recording stopped on the camera match check. Clamped the original close-up offset to zero beyond its high preset. Also wait for ocean colour at the seed 3 west bay. Repeated successfully with a held reference still and live miniature flight. Reviewed the contact sheet and sampled full frames. Local H.264 at 1440 × 810, 38.5 s, five narration clips. Verify by running the preceding video command with `tools/scene-tests/miniature.video.mjs` and `artifacts/videos/miniature`. The original video recipe selects real scale. The check script now defaults to miniature and accepts `--real` for the earlier route.
- Limits visible in Terrain versus Auto. A neighbourhood dry at the original scale can span river branches when enlarged. Meadow paint obscures them. Lane ends fade without connecting anywhere. Keep this single-plot experiment isolated until a region-scale footprint respects shorelines and river crossings. Test several adjacent settlements, including a bridge, before selecting final dimensions. No new library API.

#### Miniature flight cost

Same machine and protocol as the first trial, now using the full globe-to-street return flight (46.08 to 1,440 km). The old benchmark followed a local route. Compare modes within the new flight. Do not attribute differences between routes to scale alone. Chrome 158, headless 1080p, WebGPU, RTX 3080 Laptop, fixed light and no clouds. Three 360-frame windows per mode. Times in ms, median of medians and range of p95s.

| Mode | Frame median | Frame p95 | Worst gap | GPU median | Gaps over 16.7 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Bare | 6.0 | 6.8–7.0 | 9.4 | 1.890 | 0 |
| Paint | 6.1 | 6.6–16.1 | 24.7 | 2.542 | 13 |
| Meshes | 6.1 | 6.7–13.7 | 21.5 | 2.634 | 13 |
| Auto | 6.0 | 6.6–6.9 | 11.9 | 2.621 | 0 |

All timer self-tests passed, all windows flagged noisy. Long gaps clustered in the first Paint and Meshes windows. At least one early frame in each of the first bare and Paint passes had three draws instead of four. Verify the water pipeline before timing cold starts. Automatic retained 476 parts and 12 draws from orbit versus 852 parts and 17 draws close. There is no meaningful measured GPU win over forced meshes here. Detailed startup sample was 6.78 s for world preparation, then 25 ms search, 1 ms layout, 14.1 ms tile painting, 3.4 ms batches and 4.6 ms CPU texture submission. Estimated 29.33 MiB for mipmapped tiles plus 63 KiB for instance transforms and colours. Measure a packed regional texture before repeating this cost per village.

### 2026-12-15 — River towns

[Seed 3 towns](http://triangular-demo.localhost:4200/planet-showcase?seed=3&detail=valley) replace the single miniature by default. Use Follow road for a 14 s pass and Fly for a 20 s globe–bridge–globe zoom. Retain the [single miniature](http://triangular-demo.localhost:4200/planet-showcase?seed=3&detail=valley&layout=single) and metre-scale routes. No change to the public library.

- The earlier plot hid a river under the hall. Use the baked drainage lattice in the same tangent frame as the ground shader. Hand place two streets and a route for this seed. Fit both decks across their full widths, carry the road to their ends, veto wet lots, keep trees out of streets and fields. Cut the meadow back from the banks and draw fixed shadows and water streaks on the base tile. Both deck markings share their bearings with the 3D spans.
- Two halls, ten houses, two spans, 118 conifers, 139 broadleaf trees, 153 rocks and 15 field strips. Shared build passed. Nine ChromeHeadless tests passed including bilinear sampling, unbounded water rejection, repeatability and road connections. First browser attempt timed out waiting for visible terrain. Extended that wait and added the sea colour check before timing. The 720p check passed, including the alternate camera, full loop of presets and transition samples.
- Scope is one flat, graded miniature patch. The ground material depicts water and still highlights. Fixed light, no clouds. The road pass pans a camera. No routing, moving units, river simulation or claim of general placement on other seeds. Check fit across a second drainage network and profile the world bake before repeating this cost for many regions.

**Zoom performance.** Chrome 158 headless, RTX 3080 Laptop, WebGPU 1920 × 1080 at 1×. Same seed, grade and poses for each mode, 80 warmup frames then 360 measured frames in each of three passes. Bare omits the detail layer. The other modes rotate order. Time in ms, median of medians and range of p95s. The lateral road pass was excluded.

| Mode | Frame median | Frame p95 | Worst gap | GPU median | Draws |
| --- | ---: | ---: | ---: | ---: | ---: |
| Bare | 6.1 | 6.5–6.6 | 9.2 | 1.961 | 4 |
| Paint | 6.1 | 6.5–6.9 | 11.6 | 2.552 | 4 |
| Meshes | 6.1 | 6.5–7.2 | 8.4 | 2.588 | 17 |
| Auto | 6.1 | 6.6 | 11.6 | 2.601 | 12–17 |

All 12 timer self-tests passed with no invalid windows. All windows rated noisy. Zero gaps over 16.7 ms in 4,320 frames. Auto had 1,594 active parts close and 585 at globe distance. No measured GPU advantage over forced meshes. The camera target and yaw changed from the single miniature trial. Compare modes within this run.

Detailed startup sample was 9.79 s for world preparation, 30.5 ms search, 19.9 ms layout, 29.6 ms tile paint, 6 ms batches and 6.7 ms CPU texture submission. Bare world preparation took 10.37 s. These are individual startup samples, excluding the wait for all rendering pipelines. Estimated 29.33 MiB mipmapped texture storage shared by both towns and 118 KiB for matrices and colours.

Local-only evidence under `artifacts/094/valley/` comes from `node tools/valley-check.cjs --thresholds` for stills and `node tools/valley-check.cjs --measure` for `results.json`. Run timings in isolation. Specs use `node node_modules/@angular/cli/bin/ng.js test demo-app --watch=false --browsers=ChromeHeadless --include=**/valley.spec.ts`.

The narrated zoom and street pass ran at 1× for 53.33 s with six local voice clips. Checked the contact sheet and sampled encoded frames at 15, 27, 46 and 50 s including the return from paint to meshes. Local-only H.264/AAC recording at 1440 × 810, 30 fps under `artifacts/videos/river-towns/run-kD1Vl4/`. Regenerate in isolation with `node node_modules/@daxur-studios/stop-motion-ui/bin/stop-motion-ui.mjs run tools/scene-tests/river-towns.video.mjs --codec h264 --out artifacts/videos/river-towns --json`.

## 2026-12-15 — Settled planets

[Interactive trial](http://triangular-demo.localhost:4200/planet-showcase?seed=17&detail=world) · [plan](../plans/094_planet-showcase.md#generated-surface-detail-trial)

The opt-in world trial samples the baked six-face river and height arrays for each seed. The same seed gives a repeatable sequence of potentially usable sites. The first must be sunlit for the tour. Later sites may be on either hemisphere. Each candidate gets a river bearing estimate and up to two alternative orientations. The sampler tests both deck edges, each approach across its width, streets and dry lots. Each accepted district has a single bridge and two towns. It stops at 48 pairs or exhaustion. The observed counts are for this spacing and search policy, not a theoretical population limit.

Trees start on a jittered equal-area spiral. Patch noise, latitude, elevation, drainage, street and lot clearance determine cover. A quarter-density test takes a repeatable subset. Buildings use the previous trial's part shapes in three shared geometry batches. A spatial grid groups the woods for distance culling. Mesh coverage fades into ground paint with distance. A six-face atlas at 1536 px per face holds the roads, fields and distant crowns. A separate 1536 px texture holds the selected crossing's road and bank detail and fixed-light shadows. Selection repaints it, zooming does not. Estimated mipmapped RGBA8 storage is 84 MiB across all counts, excluding CPU canvases, driver overhead and the underlying planet. The earlier single-district mode is still available.

Run `node tools/inhabited-check.cjs` for headless stills and `node tools/inhabited-check.cjs --measure` in isolation for the complete comparison. The latter also captures stills before timing. Inspect `artifacts/094/inhabited/results.json` with `node tools/inhabited-summary.cjs`. Use `node node_modules/@angular/cli/bin/ng.js test demo-app --watch=false --browsers=ChromeHeadless --include=**/valley.spec.ts` for the placement and existing detail tests.

### Results

Headless Chrome 158 on an RTX 3080 Laptop GPU, WebGPU, 1920 × 1080 at 1×, clouds and clipmap off. Within each seed all five configurations reused the terrain, primary site and camera route. Each window warmed for 80 frames and measured 360 frames over the globe → bridge → globe trip. Each setting ran three times. Values below are the medians of the three GPU medians and of the three wall-frame p95s, in ms. Wall times include browser pacing. The two-town control includes both surface textures. Zero trees means no placed tree instances or crown stamps, with the planet's background biome material retained.

| Seed | Towns | Trees | GPU median | Frame p95 | Worst frame | Peak draws |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 3 | 2 | 0 | 2.115 | 6.8 | 9.2 | 7 |
| 3 | 24 | 0 | 2.126 | 6.9 | 11.0 | 7 |
| 3 | 46 | 0 | 2.124 | 6.8 | 17.6 | 7 |
| 3 | 46 | 2,828 | 2.144 | 6.6 | 22.7 | 56 |
| 3 | 46 | 10,986 | 2.210 | 6.7 | 19.8 | 64 |
| 17 | 2 | 0 | 2.106 | 6.5 | 8.0 | 7 |
| 17 | 24 | 0 | 2.095 | 6.7 | 8.0 | 7 |
| 17 | 74 | 0 | 2.140 | 6.6 | 11.8 | 7 |
| 17 | 74 | 4,160 | 2.150 | 6.5 | 7.5 | 58 |
| 17 | 74 | 16,246 | 2.216 | 6.8 | 16.4 | 63 |
| 42 | 2 | 0 | 2.169 | 6.6 | 14.8 | 7 |
| 42 | 24 | 0 | 2.186 | 6.6 | 8.9 | 7 |
| 42 | 72 | 0 | 2.235 | 6.5 | 22.7 | 7 |
| 42 | 72 | 3,627 | 2.193 | 6.7 | 18.3 | 55 |
| 42 | 72 | 14,758 | 2.237 | 6.7 | 12.8 | 60 |

All 45 GPU timer self-tests passed with samples and no invalid reasons. All windows were noisy. Counts and densities ran in increasing order. Treat the measured 0.068–0.110 ms change from the two-town control to full density as descriptive. Across the complete sweep 5 of 16,200 frame gaps exceeded 16.67 ms, including 1 of 3,240 in the fully populated settings. Peak full-density draws ranged from 60–64, falling to 7 at orbit. Architecture remains in 3D. Tree coverage changes with projected scale. These are static views with a moving camera, without unit simulation, map morphing, dynamic clouds or live construction.

| Seed | Bridges | Houses | Day / night pairs | Initial terrain (s) | Search (s) | Full population incl. search (s) | CPU texture submission (ms) | Instance data (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 3 | 23 | 216 | 19 / 4 | 7.21 | 1.46 | 1.73 | 7.8 | 2.95 |
| 17 | 37 | 346 | 31 / 6 | 7.91 | 1.74 | 2.00 | 9.6 | 4.43 |
| 42 | 36 | 345 | 13 / 23 | 9.06 | 1.47 | 1.76 | 9.0 | 4.09 |

Each startup is a single sample. Terrain includes bake, shaping and water lookup preparation. Population includes search, woodland, canvas commands and batching. Neither figure captures all asynchronous shader compilation, GPU transfers or first visible frame latency. Rebuilding populations against existing terrain took 54–69 ms for two towns, 171–432 ms for 24 towns and 1.62–2.99 s for the full scene. Search dominates the full cost. Cache the bake and the list of accepted crossings by world and layout version, then measure repeated loads and crossing changes. The current synchronous search can block the page.

Twelve headless specs passed. The three seeds each yielded both day and night placements. An early check saw water before a usable first view. The capture and timing tools now check land pixels and reapply a preset if necessary. Inspect the sample images under `artifacts/094/inhabited/`. The model uses one two-street pattern with varying lots, fields, bending and orientation. It does not route between districts. Foundation and deck alignment are approximate on slopes. Shadows use the fixed light, and the detailed texture follows only the selected crossing. Other camera angles, every individual site, arbitrary seeds, mobile hardware and physical traversal remain unverified.

The generated bridge centres occupied 6, 8 and 7 octants on seeds 3, 17 and 42 respectively. Minimum pairwise separation exceeded 194 miniature units on all three. Review the repeated town pattern, isolated fields on snow and foreground tree occlusion in the recording.

To repeat the narrated capture, set `SHOWCASE_SEED` to each of 3, 17 and 42 and run `node node_modules/@daxur-studios/stop-motion-ui/bin/stop-motion-ui.mjs run tools/scene-tests/inhabited.video.mjs --codec h264 --out artifacts/videos/inhabited/seed-<seed> --json` in isolation. The three local clips (run-YeG4mw, run-Jmd6Q0, run-Yi3frT) are joined in that order without re-encoding in `artifacts/videos/inhabited/three-worlds.mp4`. Checked all three contact sheets, sampled encoded frames and verified non-silent AAC. 74.44 s, 1440 × 810, H.264, nine narration clips. No full listening pass.

## 2026-12-15 — Regional roads

[Follow road on seed 17](http://triangular-demo.localhost:4200/planet-showcase?seed=17&detail=world) · [Plan](../plans/094_planet-showcase.md#generated-surface-detail-trial)

**Placement.** Streets vary in length, drift, frontage, farm depth and gaps. Each bank gets a striped market, twin-towered keep or spire. The roofs and landmark parts share the existing geometry batches. Both banks still need a hall and at least two homes.

**Routing.** Try nearby districts in order of increasing separation, within 460 miniature units. Each edge links two already bridged districts. A bounded weighted A* search uses a local tangent plane, multiple street ends and junctions on the bridge approaches. It penalizes elevation change and checks dry shoulders, lot clearance and relief. Shortcuts and rounded bends must also fit. A clearance pass removes intersecting fields and keeps trees off the route. Project the same line onto the global atlas and the close plot. Short alternate routes are allowed. These are regional connections, with neither a shortest-path guarantee nor a proof that an unlinked pair is unreachable. Intersecting painted lines outside towns do not create extra routing nodes.

**Cache.** IndexedDB keeps the last three writes, keyed by generator revision, bake arguments including layout and world, seed, light, pair limit and density. Bump the revision in `planet-cache.ts` for relevant generator changes. Store heights, drainage, plot descriptions, routes and packed forest records. Rebuild the height pyramid, terrain queries, painted textures and instance buffers. Disk failure falls back to generating locally. Reload can beat renderer startup, so wait for the graphics backend before uploading textures. The first smoke saw unfinished writes. The test now waits for the transaction and compares checksums over height bytes, drainage, plots, roads and trees after a real reload.

**Verification.** 17 headless valley specs passed, including synthetic wetlands, disconnected land, repeatable placement, serialization and three-entry eviction. The shared host rebuilt during an early seed 42 reload. Discarded that attempt. The final comparison uses `node tools/inhabited-check.cjs --measure` and `node tools/inhabited-summary.cjs` with outputs in `artifacts/094/networks/`. The script without the flag checks the same three reloads and writes stills. Reproduce the narrated pan and zoom with `node node_modules/@daxur-studios/stop-motion-ui/bin/stop-motion-ui.mjs run tools/scene-tests/regional-roads.video.mjs --codec h264 --out artifacts/videos/regional-roads --json`.

### Cold and cached

One new browser context per seed, then reload in that context. Preparation starts at the terrain request and includes scene population, texture submission and any cache write. The longer navigation time is measured until the page's scene-ready and preparation flags were observed. It includes browser and development host overhead. It does not guarantee the first fully shaded frame. All three pairs of checksums matched. Numeric payloads were 30.6–30.9 MiB per seed, excluding objects and database overhead. The mipmapped 84 MiB surface budget is unchanged. Follow road prepares the next plot in a temporary 9 MiB canvas before switching at midpoint.

| Seed | Towns | Trees | Regional links | Towns in multi-crossing networks | Largest network | Routing | Preparation first → cached | Navigation first → cached |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 3 | 46 | 10,804 | 18 | 40 | 20 | 157 ms | 11.10 → 0.33 s | 13.36 → 6.62 s |
| 17 | 76 | 15,591 | 30 | 68 | 28 | 267 ms | 9.82 → 0.58 s | 11.70 → 8.35 s |
| 42 | 72 | 14,175 | 26 | 62 | 16 | 153 ms | 7.84 → 0.45 s | 9.40 → 6.45 s |

### Rendering

Headless Chrome 158, WebGPU on RTX 3080 Laptop, 1920 × 1080 at 1×. Same five population settings and 80 + 360 frame zoom protocol as above. Full-density columns use the median across three windows for each seed, with the worst individual gap reported separately. Limits include new layout counts, different runs, development builds and 42 noisy windows out of 45. All 45 GPU timer checks passed. Treat as indicative. Comparable median GPU time gives no evidence of a substantial new rendering cost. The prior trial had 5 gaps over 16.67 ms across all settings, now 51 of 16,200. These occurred even with only two towns. The cause is unresolved.

| Seed | Prior → current GPU median | Prior → current frame p95 | Worst full zoom | Peak draws | Road pan p95 / worst | Handoff frame |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 3 | 2.210 → 2.225 ms | 6.7 → 7.0 ms | 221.4 ms | 63 | 7.7 / 61.6 ms | 6.0 ms |
| 17 | 2.216 → 2.213 ms | 6.8 → 7.3 ms | 11.2 ms | 62 | 7.4 / 34.2 ms | 6.6 ms |
| 42 | 2.237 → 2.238 ms | 6.7 → 6.6 ms | 8.2 ms | 60 | 7.0 / 27.6 ms | 6.2 ms |

One of 3,240 full-density zoom frames exceeded 16.67 ms. Worst gap across the entire matrix was 475.1 ms at 72 towns without trees. Separate 360-frame pans over the second daylight route per seed had eight gaps over 16.67 ms out of 1,080. The pan excludes preparation on button press. Stills and the video use the first daylight route. Investigate long frames and navigation latency separately before claiming smooth playback. The demo does not implement traffic, trade, access rights or unit movement.

## 2026-12-15 — Startup and flight costs

**Keep the existing cell representation.** In the inhabited showcase the large cold cost was sampling 6,303,750 positions, then shaping the surface and finding dry town sites. The 1,000-cell world itself took about 0.12–0.22 s in the initial browser traces. At 10,000 cells the old hull scan did become expensive. Address those costs separately.

### Shared cell generator

Every 64 insertions, the incremental hull can retire faces whose visibility region cannot contain any remaining point. For a unit normal n, a face vertex a and a visible point p of squared length at most R², |p−n|² < R² + |n|² − 2 n·a. Compare the southern edge of this ball to the highest remaining y, with a conservative rounding margin. No assumption that the input is sorted. Keep surviving faces in insertion order, including retired ones, since the dual graph uses the first neighbour for cyclic ordering. There is no graph format or numerical rule change. Unordered inputs may still take quadratic time.

`node tools/planet-cell-bench.cjs 57a5f610` compares the previous hull file against the current one in an otherwise identical Node 22 build. Timing covers jittered Fibonacci sites (0.15), two Lloyd passes, final triangulation and dual cells. It excludes hashing, ecology, terrain and persistence. One paired observation per size and seed, reversed order on seed 17, after a small warm-up. SHA-256 of sites, ordered faces, neighbours and corners matched on all nine pairs. Original raw results in `artifacts/094/startup/cells.json`. The repeat command writes into a reference-specific subdirectory.

| Cells | Previous median | New median | New range |
| ---: | ---: | ---: | ---: |
| 1,000 | 57.8 ms | 23.0 ms | 22–28 ms |
| 3,000 | 398.6 ms | 88.6 ms | 84–89 ms |
| 10,000 | 18,102 ms | 960 ms | 957–997 ms |

### Navigation and generation

[Inhabited seed 17](http://triangular-demo.localhost:4200/planet-showcase?detail=world&seed=17) uses up to six temporary workers on a cache miss. Each samples whole faces using the engine's texel coordinates and height sampler. Transfer buffers to one remaining worker for shaping, drainage, siting, routing and tree placement. The page rehydrates the same packed map used by persistent storage. The pool closes on completion, cancellation or failure. A worker error falls back to the stock baker. On cache hits, skip mounting the flat terrain placeholder. The other showcase modes retain their existing baker. Only the hull optimization is in the shared library.

`node tools/planet-startup.cjs paired --compare --all --check-image --flight` then `node tools/planet-startup-summary.cjs paired`. Chrome 158 headless, WebGPU, RTX 3080 Laptop, 1920×1080, development host. New browser context per seed and variant, followed by a real reload. The serial control (`startup=serial` in development) also includes the improved hull. One pair per seed with order reversed on 17. Navigation ends at the first completed render submission containing the actual baked terrain, population and water. This is later than the old readiness flag. It does not measure physical presentation. Pixel checks run afterwards at town zoom. No timed screenshots. All 12 loads passed the green-land check and matched their seed's pre-change height, river, settlement, road and tree checksum. Reviewed sample images of all three seeds. Seed 42 still has a sharp snow boundary.

| Seed | Cold serial → parallel | Reload serial → parallel | Face sampling serial → parallel | Longest cold main task |
| ---: | ---: | ---: | ---: | ---: |
| 3 | 12.71 → 9.61 s | 6.70 → 5.23 s | 6.20 → 1.64 s | 2.11 → 0.88 s |
| 17 | 13.93 → 8.11 s | 4.74 → 4.30 s | 6.11 → 1.31 s | 3.33 → 0.83 s |
| 42 | 11.79 → 7.33 s | 4.72 → 4.74 s | 5.41 → 1.45 s | 2.24 → 0.89 s |

Parallel face timing includes worker startup and world construction. Serial face timing sums the six sampling loops only. Parallelism increases peak CPU demand and memory. Worker count follows available logical cores, with six on this machine. Low-memory devices and other games remain untested. On reload, 0.36–0.46 s of world preparation left 2.66–3.22 s after preparation before the combined frame. Direct WebGPU timing showed one terrain pipeline and one water pipeline compiled in sequence (previously two terrain and one water). A flat preview still overlaps generation on a miss. Investigate reusing the final terrain and water pipelines across world changes and the CPU atmosphere lookup build before changing the terrain representation. Do not overlap calls to the same renderer’s single-slot compile state.

### Frame intervals

[Testing entry](http://triangular-demo.localhost:4200/planet-showcase?seed=17&detail=world&testSuite=inhabited-17&testVersion=1). `npm run test:run '--' --url "http://triangular-demo.localhost:4200/planet-showcase?seed=17&detail=world" --suite inhabited-17 --version 1 --profile headless-hardware --repetitions 3 --no-thumbnails --require functional`. Read with `npm run test:summary '--' --suite inhabited-17 --last 2`. Each case performs two 360-frame orbit–bridge–orbit passes at crossing 1. Cloud layer off, fresh water on. Track each interval from render completion to the following tick (including the camera command), tick to render submission, selector time and GPU median. Abort releases subscriptions and the sampler. The host restores the camera, selector and crossing.

In the first run (13:53), the largest 134.5 ms render gap included 131.8 ms between ticks. No tick-to-render sample exceeded 6.8 ms. Median land selection was 0.9 ms with quadtree and 0.2 ms with clipmap. The runner warned of GPU throttling. An independent Chrome trace of a 99.5 ms gap showed no overlapping page task above 4.9 ms. On the later three-seed quadtree diagnostic (1,440 frames per seed), no interval exceeded 16.67 ms, worst 9.8 ms, p95 6.5–6.6 ms, GPU medians 2.21–2.26 ms. These instrumented windows include an independent animation callback and a queue completion observer and were rated noisy. The earlier intermittent stalls are unresolved. No evidence identifies the selector, garbage collection or a particular driver as their cause.

The 14:32 repeat used the improved hull and waited for the combined frame. Both selectors passed the automated checks across three repetitions each. Quadtree versus clipmap median land cost was 0.70 versus 0.20 ms, median GPU 2.60 versus 2.53 ms and frame p95 7.4 versus 7.0 ms. Quadtree peaked at 16.6 ms. A clipmap repetition had 20 gaps above 16.67 ms and the worst reached 27.1 ms. Tick-to-render peaked at 22.5 ms while clipmap selection never exceeded 1.7 ms. The ordering of the worst gaps reversed from the earlier run. The runner again warned of throttling, and headless hardware power was unverified, so both performance verdicts are inconclusive. Leave the current selector default in place. A follow-up should profile browser scheduling, GPU submission and presentation in the same trace during a reproduced hitch.

Verification passed for 362 worldgen specs, 19 showcase specs, the package build and the demo build. The first package build lost the cache entry while another package build was writing the same output directory. The isolated rebuild succeeded. No public API change.

## 2026-12-15 — Land and water startup

**Keep the planet geometry and the quadtree default.** Reloading the three showcase worlds took a median 3.24 s, down from 4.95 s. The six final frames showed the populated terrain and water together. A separate diagnostic points to long waits between browser callbacks. The hitches remain open.

- In the populated showcase, preload the existing persistent Earth atmosphere tables at the current radius while reading the saved map. Attach the atmosphere before warming the terrain. A storage miss still does a full bake. A cold air model took 865–1,022 ms to construct, versus 2–3 ms on reload. Other showcase modes retain eager setup.
- In the shared terrain components, collect same-turn meshes by renderer and engine. Pass one traversal group to Three without moving any mesh from its parent. WebGPU can build the two pipelines concurrently inside one call. Keep the renderer's call queue, stale mesh checks, error reporting and timeout. Each batch waits for its slowest member. This can delay a simple surface sharing the frame with an expensive one. No API change.
- The preview still compiles on cold loads. Existing saved worlds remain valid. Keep a cold-start worker for atmosphere tables as a possible follow-up.

### Startup measurements

Chrome 158 headless, WebGPU, RTX 3080 Laptop, 1920×1080. One run per seed per build on the development host in order 3, 17, 42. Same parallel world generation, new context for each seed and reload in that context. Navigation to the first submitted populated land and water frame, excluding the image and flight checks. Pipeline overlap is the intersection of the final two asynchronous creation intervals. Separate machine runs with variable clock speeds, so these are sample times.

| Seed | Cold before → after | Reload before → after | Reload pipeline overlap before → after | Longest reload task after |
| ---: | ---: | ---: | ---: | ---: |
| 3 | 11.83 → 10.24 s | 4.95 → 3.39 s | 0 → 1.42 s | 280 ms |
| 17 | 11.02 → 8.28 s | 6.21 → 2.24 s | 0 → 0.74 s | 191 ms |
| 42 | 9.56 → 7.73 s | 4.62 → 3.24 s | 0 → 1.27 s | 214 ms |

All heights, river, settlement, road and tree checksums matched. All town images passed the land check. Mean absolute RGB channel difference across the central 1520×690 crop was below 0.01 on the 0–255 scale for each of the six pairs. Reviewed the three reloads. The snow boundary on 42 remains. Local data under `artifacts/094/startup/prior-warmup` and `joint2`. Reproduce the new run with `node tools/planet-startup.cjs <fresh-directory> --all --check-image --flight --both --gpu-trace` then `node tools/planet-startup-summary.cjs <fresh-directory>`. The existing `startup=serial` control also changes generation, so it cannot isolate this change.

### Frame pacing

Each run included 1,440 warm submitted frames per selector and seed. All twelve windows were noisy. In the earlier trace 57 of 8,640 intervals exceeded 16.67 ms. All 57 coincided with late browser animation callbacks and 56 with late delivery of the preceding queue completion. Six also spent more than 16.67 ms between tick and submission. The worst gap was 116.2 ms including 3.8 ms from tick to submission. Use the first trace for interval counts only on clipmap, as its second trace anchor was stale. The diagnostic now clears the anchor between flights.

The later trace also captured Chrome GPU and compositor threads, so do not attribute a difference in hitch counts to startup changes. There were 13 long intervals in 8,640 frames, 11 quadtree and 2 clipmap. All 13 had late animation callbacks, 12 had late queue notifications and none exceeded 5.7 ms of tick-to-submit work. GPU pass checks passed in all six flights. No measured frame's summed render passes exceeded 3.63 ms. Readbacks arrive in batches and do not include every browser or presentation cost.

On seed 42 the worst 56.9 ms gap included 54.2 ms before the next tick. Both Chrome GPU main and Viz compositor threads had about 53.4 ms without recorded activity while the vsync thread kept ticking. On seed 3 one 29.3 ms gap overlapped a 31.4 ms raster task in Chrome's GPU process. These traces can reveal a gap in reported work, but they cannot identify the precise browser, OS or driver wait or establish screen presentation. Next compare identical flights with normal and reduced HUD updates, including a stationary view. Keep the engine FPS panel visible. Do not choose a terrain selector on these outliers.

Verification passed for 61 terrain component tests, the package and shared demo builds, and the untraced `inhabited-17@v1` flight checks at 16:09 UTC (three repetitions per selector, 4,320 frames). The runner reported GPU throttling and an unverified headless power profile. Performance remains inconclusive. Quadtree / clipmap median land selection was 0.90 / 0.20 ms, frame p95 was 7.50 / 6.70 ms and peak interval was 58.40 / 58.10 ms. Both showed gaps over 55 ms between render and next tick. Clipmap also had a tick-to-render maximum of 22.60 ms, with selection never over 2.80 ms. Earlier checks caught two flat terrain specs expecting immediate compilation and an invalid DOM lookup for the air model. The specs now await scheduling while checking serialization. The probe reads the Angular view child. Both checks passed on repeat.

## 2026-12-15 · HUD and browser frame pacing

A stationary town view also hitches. Hiding the entire planet control panel and FPS display did not prevent long zoom frames. Keep the renderer and the normal HUD. This is a development-page diagnostic alongside [inhabited-17 v1](http://triangular-demo.localhost:4200/planet-showcase?detail=world&seed=17&testSuite=inhabited-17&testVersion=1). The existing suite and its settings are unchanged.

### Untraced comparison

Chrome 158 headless, 1920 × 1080, WebGPU on RTX 3080 Laptop, seed 17, first crossing, quadtree, fresh water, clouds off. Four rounds, 1,080 measured intervals each after 180 warm-up frames. Reverse order within each pair of rounds. The camera either rests at Towns (0.32) or completes three identical 360-frame orbit to bridge and back paths. The probe checks camera displacement per frame, the slider, compact FPS header mutations, land, water, population and active selector. Frozen holds the visible slider and FPS display constant while telemetry continues. Hidden also hides both panels, removing the glass blur. The same tab ran controls before and after the planet with no engine or UI. Clear draws a changing colour on a full-size WebGPU canvas on the same adapter.

| Case | Over 16.67 ms in each round | Total / 4,320 | Interval p95 ms | Worst ms | Tick to submission p95 ms |
| --- | --- | ---: | ---: | ---: | ---: |
| Blank page | 5 / 1 / 3 / 2 | 11 | 6.4 | 31.1 | — |
| Clear only | 3 / 6 / 7 / 2 | 18 | 6.2 | 28.0 | — |
| Still, live | 4 / 5 / 3 / 2 | 14 | 6.5 | 89.4 | 1.3 |
| Still, frozen | 6 / 5 / 7 / 6 | 24 | 6.5 | 38.1 | 1.3 |
| Still, hidden | 5 / 4 / 2 / 1 | 12 | 6.5 | 37.7 | 1.4 |
| Zoom, live | 29 / 10 / 0 / 5 | 44 | 6.8 | 127.8 | 4.1 |
| Zoom, frozen | 10 / 7 / 0 / 4 | 21 | 6.6 | 50.6 | 3.2 |
| Zoom, hidden | 10 / 12 / 1 / 26 | 49 | 6.7 | 54.3 | 3.4 |

All 164 long planet intervals overlapped delayed animation callbacks. The time from previous submission to next tick accounted for 92% of the total duration of these intervals. That includes camera setup, UI and other work between renders. Only 15 also had an animation timestamp delta above budget. In 152 cases the preceding queue completion arrived over budget in JS. This notification is only an upper bound on completion. The 127.8 ms interval included 124.4 ms before the tick and 3.4 ms from tick to submission. The 89.4 ms stationary interval split into 88.3 and 1.1 ms respectively. All 24 GPU self-tests passed, measured complete GPU pass sums stayed below 3.63 ms. The samples arrive in batches and exclude browser compositing and presentation.

Machine-wide CPU load varied from 11% to 51% during planet cases. All 24 windows were noisy. One round contributed 29 of the 44 live zoom misses, another 26 of the 49 hidden zoom misses. The blank page shows some misses can happen without game code. It cannot establish a percentage caused by Chrome, the OS or the driver. The two controls had no gaps over 33.33 ms, compared with 27 on the planet. Check callback spacing separately from displayed frames and do not extrapolate these headless results to visible gameplay.

### Separate Chrome trace

Two reverse-order rounds with the same scene and adapter, 2,160 intervals per condition. This run adds tracing overhead and a zoom variant that updates only the displayed slider every 100 ms plus endpoints. Never combine the counts with the untraced comparison. All 14 planet GPU checks passed and all 14 sampler verdicts were noisy.

| Case | Over budget by round | Peak ms | Long gaps on both browser threads | Long raster tasks overlapping a miss |
| --- | --- | ---: | ---: | ---: |
| Blank | 0 / 0 | 15.0 | 0 | 0 |
| Clear only | 11 / 1 | 62.2 | 11 | 0 |
| Still, live | 1 / 3 | 23.3 | 0 | 1 |
| Still, frozen | 21 / 2 | 55.3 | 21 | 0 |
| Still, hidden | 5 / 7 | 46.6 | 10 | 0 |
| Zoom, live | 18 / 12 | 85.6 | 22 | 3 |
| Zoom, frozen | 7 / 1 | 57.4 | 8 | 0 |
| Zoom, hidden | 2 / 14 | 49.6 | 14 | 0 |
| Zoom, slider limited | 6 / 13 | 60.9 | 17 | 0 |

Of 112 planet misses, 92 contained gaps above 16.67 ms in recorded activity on both CrGpuMain and VizCompositorThread while the vsync thread kept reporting events. The same pattern occurred in 11 of 12 clear-only misses, including 61.5 ms without GPU main events in the 62.2 ms interval. Gaps are absences of trace events, not proof that a GPU went idle. In four other planet misses Chrome's GPU process reported a RendererRasterWorker task over budget, all with the live HUD. The longest ran for 90.15 ms inside a command buffer flush overlapping an 85.6 ms zoom interval. The trace cannot identify a particular element responsible for the flush.

The slider changed 1,044 times per normal flight window and 67 / 68 times with the limit. Total recorded layout duration fell from 321 to 23 ms across the two windows (93% less), paint from 294 to 122 ms (59% less). These are browser event durations, not frame savings. Slow intervals fell from 18 to 6 in the first pair and rose from 12 to 13 in the second. Leave manual input responsive. Before changing the game, compare the same planet and clear-only canvas under a visible hardware profile with actual presentation timestamps. Separate a headless scheduling artifact from visible dropped frames.

### Reproduction

Local only, from the workspace root with the shared demo already serving. Use fresh names in place of `matrix1` and `lanes1`. Run each benchmark separately on an isolated machine. No production changes or UI switches required.

```text
node --test tools/planet-pacing.test.cjs
node tools/planet-pacing.cjs matrix1
node tools/planet-pacing-summary.cjs matrix1
node tools/planet-pacing.cjs lanes1 --trace
node tools/planet-pacing-summary.cjs lanes1
```

Per-window measurements and compact summaries live under `artifacts/094/pacing/<name>/`. The four local analysis checks cover callback attribution, queue delivery, GPU validity, trace alignment and error cleanup.

## 2026-12-15 · Inhabited atlas and moving longitude

**[action]** Open [the populated world](http://triangular-demo.localhost:4200/planet-showcase?seed=17&detail=world). Compare Off, Voronoi and Hex in Region, then Atlas → Flat map → East 120° → Centre crossing → Sphere → Exit atlas. The gold ring follows the selected crossing. A new crossing resets the centre to its own latitude and longitude. The longitude slider changes the projection cut, with the camera following its normal. Zoom in to see the terrain paint. The existing 3D instances are globe-only. During the bend the map uses the painted settlements and forests. Bridges still need dedicated map symbols, and the projection poles can show plain strips.

**[decision]** Keep the geography fixed for this comparison. Voronoi uses the 1,000 existing world cells. Hex uses the spherical Voronoi dual of a frequency-ten icosahedron with 1,002 sites. The border shader reuses its two textures and changes the cell ID and neighbour tables together. Build the regular graph on first selection. The same graph interface and route finder serve both. Changing grids in this visual comparison does not convert ownership or save data.

**[verification]** 23 headless atlas and valley specs passed, including 990 six-sided and 12 five-sided cells, reciprocal adjacency and a short path across ±180° on each graph. The seed 17 browser check verified land and water at 0, 0.5 and 1, the same site array, return to the initial longitude, normal detail after motion and interruption mid-turn. This does not test picking, unit costs, visibility or other seeds.

**[finding]** Changing the centre invalidates the terrain patch projection and the pole meshes. For a full-width pan only, draw all sides with the simpler globe selector and 64 rays per pole fan. Restore the stretch metric and 1,024 rays 140 ms after the last centre change or immediately on exit. Keep the existing selector while zoomed in. This is a demo choice. No shared defaults changed.

Headless Chrome WebGPU on NVIDIA Ampere, 1440 × 810, seed 17 with Hex, two 180-interval samples per case. Median milliseconds between engine render submissions while panning 120° east and back. The controlled runs reversed the selector order. Different ray counts ran separately. All GPU self-tests passed.

| Pole rays | Stretch metric | Median ms by pass | Over 16.67 ms |
| --- | --- | --- | --- |
| 1,024 | on | 36.0 / 34.0 | 360/360 |
| 1,024 | off | 42.1 / 30.4 | 360/360 |
| 64 | on | 22.5 / 19.6 | 349/360 |
| 64 | off | 7.1 / 6.6 | 0/360 |
| Automatic during pan | automatic | 6.9 / 6.7 | 0/360 |

**[verification]** Automatic full-width pan p95 was 8.9 / 9.8 ms. The stationary flat view had median 6.1 / 6.0 ms and two intervals over budget. Folding to the globe and back had median 6.1 / 6.1 ms and three over budget. No empty land or water selections. The pan window ends before the detail restoration. These measurements exclude first shader compilation, video recording and physical display presentation. Close pans and settling costs remain unmeasured.

Reproduce with `node tools/world-atlas-check.cjs` and separate isolated `node tools/world-atlas-pacing.cjs` runs with arguments `1024`, `64` and `live`. Raw results and stills are local under `artifacts/094/atlas/`. Record with `tools/scene-tests/world-atlas.video.mjs`.

## 2026-12-16 · Inhabited Atlas motion

**[finding]** In [seed 17](http://triangular-demo.localhost:4200/planet-showcase?seed=17&detail=world), Atlas advanced the camera in `beforeRender` after Angular had supplied the planet inputs. Land and sea agreed with each other but lagged the animation on all 2,036 moving samples. A 669 ms gap left camera and ground 0.137 apart on the 0–1 scale. During a 5× turn the projection normal trailed the camera axis by up to 0.87°. The painted borders and gold ring use the terrain's geographic direction. No independent border drift was apparent. The original 30 fps film also had a 570 ms source gap and only 25–26 source frames per second during the following bend.

**[action]** Advance motion before per-frame Angular sync, then aim the camera in late update. Limit advance to 1/30 s per frame after stalls. Preserve Equal Earth, controls and site identity. Turning the sheet away from the sun blacked out the land near 180° and exposed a bright sky edge. Carry the crossing's light with the map, including atmospheric surface lighting and sea reflections. Blend back to world lighting on the sphere. Hide the sky backdrop inside Atlas.

Keep the unbent selector and 64-ray pole fans throughout Atlas instead of restoring 1,024 rays and stretched bounds on a timer. Restore the usual policy on exit. Target 4 px geometry cells, 6 px from 4× zoom and 8 px from 7×. This trades close mesh resolution for pacing. Road paint, cell lines and the crossing still shade per pixel. Plain pole caps, globe-only 3D props and possible changes of tessellation at zoom thresholds remain limitations.

Shared terrain now uses the live morph for culling, including the first frame across zero. Compile the hidden pole fan with the ground. Reuse each unchanged cube cell's nine sample directions and bounding cap when the projection turns. Compute pole coordinates once per face per pass. This adds retained geometry and upfront shader work. Startup and memory deltas were not measured. The memo and full pack matched bit for bit in sweep, seam and warp checks.

**[verification]** Headless Chrome WebGPU, NVIDIA Ampere, 1440 × 810, Hex. Separate exclusive runs without recording. Each cell gives median / p95 / worst ms between engine render submissions. The repeat used a fresh page. Allow 650 ms for settling. These times do not measure physical display presentation.

| Motion | Before | After | Repeat |
| --- | --- | --- | --- |
| First unfold | 6.2 / 9.4 / 669.3 | 6.1 / 7.0 / 28.9 | 6.1 / 6.9 / 26.0 |
| Fold back | 6.1 / 7.9 / 12.0 | 6.1 / 6.7 / 11.9 | 6.1 / 6.6 / 169.7 |
| 5× unfold to 58% | 10.2 / 13.0 / 40.4 | 6.1 / 7.5 / 93.8 | 6.1 / 7.5 / 82.1 |
| 5× reversed leg | 9.2 / 11.2 / 16.2 | 6.1 / 7.0 / 7.6 | 6.1 / 6.8 / 8.1 |
| 1× east 120° from 165° | 8.7 / 11.9 / 13.5 | 5.8 / 9.0 / 13.4 | 6.0 / 7.9 / 11.6 |
| 5× east 30° from 165° | 43.7 / 50.6 / 55.4 | 6.7 / 9.9 / 12.2 | 6.2 / 9.1 / 10.5 |
| 8× same turn | 32.5 / 43.4 / 49.8 | 7.3 / 11.4 / 15.0 | 6.3 / 9.0 / 14.3 |

Zero projection mismatches, empty selections or marker direction changes across 3,749 + 4,879 samples, including an extra reversal. Settling went from four gaps above 16.67 ms in 524 intervals to zero in 1,193. No late pan repacks on the repeat. In separate JPEG captures, compare the last frames by 2.68 and 3.10 seconds after pan start. Pixels changing by more than 16 in any RGB channel fell from 11,957 (wide) and 28,951 (5×) to zero at both scales. Inspected the coast, crossing, grids, poles, seam and populated detail. Sampled evidence for one seed.

**[limit]** Isolated hitches remain. A separate Chrome trace aligned a 91.2 ms close-bend interval with an 89.2 ms Dawn worker task, with 0.7 ms in terrain selection and no repack. The second close unfold in the repeat peaked at 13.6 ms. The reason for the GPU worker delay and the isolated 169.7 ms return gap remains uncertain. The older fixed-frame `live` comparison gave bend p95 7.0 / 6.8 ms, no over-budget bend intervals and one over-budget interval per wide pan. All six GPU self-tests passed.

**Reproduction.** Run `node tools/world-atlas-motion.cjs current`, then `node tools/world-atlas-motion.cjs repeat repeat` for an extra reversal. Run `node tools/world-atlas-pacing.cjs live` separately. The browser check `node tools/world-atlas-check.cjs` exercises the controls, including half-bent seam crossings at 1×, 2×, 5× and 8× and exit during a turn. It passed along with 114 focused engine specs, 24 demo specs and the library build.

**Film.** Capture separately with `node tools/world-atlas-motion.cjs before film` on the original app and `node tools/world-atlas-motion.cjs after film` on the revision. The original fails the alignment assertion after saving evidence. The [Stop Motion UI recipe](../../tools/scene-tests/world-atlas-motion.video.mjs) replays actual browser frames at matched elapsed times, 1× and ¼×, with local narration. Capture and replay can repeat or omit frames. Local traces and frames under `artifacts/094/atlas/`, comparison at `artifacts/videos/world-atlas-motion/run-K2WHGK/demo.mp4`.

### Shared atmosphere and moving daylight, 16 December 2026

The inhabited world now uses [WorldAtmosphere](../../projects/triangular-engine/atmosphere/README.md) from [ER 049](049_morphing_planet_atmosphere.md). This supersedes the rotating display sun and hidden Atlas sky above. Generation, settlement placement and cache keys still use the original fixed light. The new clock changes rendering only. Day / night starts a 60-second day with an 18-degree solar latitude. Pause or drag the UTC slider to hold an instant. Turning it off restores local daylight at every longitude. Atmosphere separately controls the haze and rim.

The geographic unit direction supplies solar elevation to both land and sea. A second, bent normal supplies the effective air column. The Atlas camera looks straight down the map normal, so a depth-tested ribbon can trace the closer of the tangent and the projected cut at each latitude, with separate polar spans. The terrain and water closure triangles use the solar angle at their pole. They remain a simplified water colour. The orbit and street cameras use the sphere shell. The inhabited route no longer prewarms a physical sky table. Other planet showcase modes retain the existing physical atmosphere. Fine shadows painted into the settlement texture are static.

Headless Chrome WebGPU on NVIDIA Ampere, seed 17, Hex, 1440 x 810. Isolated runs, 70 warmup frames and 240 intervals per pose. The baseline has no Atlas sky. Times below are median GPU / p95 frame interval in ms, in run order.

| View | Prior | Fixed daylight | Moving daylight |
| --- | --- | --- | --- |
| Globe outside Atlas | 1.42 / 6.4, 1.30 / 6.3 | 1.51 / 6.4, 1.32 / 6.5 | 1.34 / 6.4, 1.24 / 6.6 |
| Atlas sphere | 1.46 / 6.4, 1.13 / 6.4 | 1.32 / 6.4, 1.12 / 6.4 | 1.51 / 6.4, 1.04 / 6.4 |
| Unfold and refold | 1.48 / 6.8, 1.47 / 6.8 | 1.42 / 6.8, 1.46 / 6.7 | 1.38 / 7.0, 1.35 / 6.8 |
| Map | 1.47 / 6.6 | 1.54 / 6.5 | 1.35 / 6.5 |

All 21 GPU self-tests passed. No interval exceeded 16.67 ms with prior or fixed light. With the clock moving, two sphere intervals and one flat interval exceeded it, out of 1,680 intervals total. The fold GPU medians improved slightly, with no consistent improvement across every view. No isolated cost for the atmosphere alone or physical display measurement.

Reproduce with `node tools/world-atlas-sun.cjs check` for controls and images and the arguments `fixed` and `cycle` for separate timing runs. The `before` trace used the prior code. With longitude zero the central 70 px square had mean RGB bytes of 114 / 15, 108 / 13 and 104 / 12 for noon / midnight on the sphere, halfway and flat. Inspected both poles, the seam, reversal, the bridge and the returned globe. Local evidence under `artifacts/094/sun/`.

The isolated live check `node tools/world-atlas-motion.cjs solar sun` kept the moving clock, projection, land, sea and camera aligned in all 3,737 samples. Five intervals exceeded 16.67 ms. First unfold peaked at 26.7 ms and the first 5x partial unfold before reversal at 85 ms. The 1x, 5x and 8x pan p95 intervals were 8.1, 8.6 and 12.0 ms. No over-budget settling interval or late pan repack. The cold close hitch reported above remains. Local trace in `artifacts/094/atlas/solar/trace.json`.

### Twilight at the limb and over the town, 16 December 2026

The inhabited demo now uses the compact [solar transmission table](049_morphing_planet_atmosphere.md) in the sky, terrain, water and settlement air path. The normal globe samples a tangent height along the viewing ray. The Atlas camera keeps the same silhouette ribbon through the projection and estimates height from its outer edge. These are approximations. The shape-specific physical lab is still the reference for scattering and arbitrary view angles. The map keeps a thinner rim and the original geographic sun. The night side retains ambient light. Generation-time shadows painted into the settlements remain static.

Use **Dusk** in the inhabited view to aim west above the current crossing and pause the clock close to sunset. The preset accounts for viewing altitude and clamps to a daily extreme where sunset is unavailable. Moving the clock then moves the shadow with the camera fixed. **Scatter** sets air strength between 0 and 3× without rebuilding a material. The halo's opacity follows the optical column so the zero setting no longer leaves a black ring on the transparent scene. The 3D walls and trees apply the terrain's aerial perspective after surface lighting. The existing baked representations still carry the settlements during the fold.

`node tools/world-atlas-sun.cjs check` checked zero and dense air, daylight and night, both longitude endpoints, reversal, return to the settlement and a fixed-camera shadow sweep. At seed 17 the centre crop at Dusk averaged 66.0 RGB byte levels and fell to 16.1 after 0.32 hours. Reviewed the resulting renders. Local images in `artifacts/094/sun/check/`, with a comparison across the three world shapes in `artifacts/094/sun/habitat.jpg`.

Isolated `node tools/world-atlas-sun.cjs cycle`, 1440 × 810 headless Chrome WebGPU, moving clock. Two 240-frame fold windows measured 1.43 and 1.39 ms median whole-scene GPU time, up slightly from 1.38 and 1.35 ms before the table. Frame interval p95 was 6.8 and 6.9 ms versus 7.0 and 6.8 ms before. All seven timestamp self-tests passed and no interval exceeded 16.67 ms across 1,680 intervals. The earlier close-zoom cold hitch is not covered by this warm comparison.

### 2026-12-16 · Inhabited coastlines and polar ice

**[finding]** Earth 42, Crossing 7, Atlas sphere, fit zoom, tiles off, 2550 × 1302. At 124° W, pan to 157° W, back to 124° W, then 87° W and back again. The same camera produced large rectangular changes in the north and two intermittent brown islands in open shallows east of it. Hiding the water exposed continuous terrain. Forcing the same triangle layout on both layers removed the rectangles and false islands, but left mostly turquoise water over the ice.

There were two causes. Land and sea drew different chords through a curved surface, with independent patch budgets (4096 and 2048), culling and split histories. The finer surface could win across a whole patch. The generated floating shelf also has broad areas clamped to sea level between raised centres. A depth tie cannot distinguish an ice shelf from an unfrozen shoal. The earlier frame alignment checks did not test either case.

**[change]** The inhabited quadtree uses one selector for both meshes. Bounds include the sea datum, water can fit the land patch budget and draws last on equal depth. Both layers see the same camera, hysteresis, folded edges and pole selection. Zoom reconfiguration rejoins them before selection. The separate clipmap experiment retains independent trees. A 1024 × 512 two-channel mask comes from the original frozen water and land cells, independent of the tile overlay. It excludes ocean fragments over ice, gives the exposed shelf its snow and blue ice shading and colours frozen projection caps. The margin is filtered and broken up in body coordinates. World generation, saved heights and the shared engine defaults are unchanged.

**[verification]** Run `node tools/world-atlas-check.cjs polar` on the managed host. The 450 × 170 ice crop changed by more than 35 in at least one RGB channel for 16,509 pixels from the initial view to the eastern return (15,199 from western to eastern return). Two shoal crops changed for 1,370 and 601 pixels. After the fix all three crops had zero such changes from initial to either return or after the full fold and unfold. All 76,500 ice and 7,720 water pixels passed colour checks. The land selections still differed (2,811 vs 2,841 patches), with the sea now matching each. Also inspected both poles, the antimeridian, halfway bend, flat sheet and a close 8× view. Local evidence in `artifacts/094/coasts/`. These comparisons target known failures. Other details can still shift with tessellation and straight stretches of the generated cell boundaries remain visible at high zoom. The separate pole closure needed one more correction below.

After joining the surfaces, before correcting the projection fan. Isolated warm `node tools/world-atlas-sun.cjs cycle`, Earth 17, WebGPU headless Chrome, NVIDIA Ampere, 1440 × 810, moving daylight. Median whole-scene GPU time for the two bends was 1.53 and 1.53 ms (previously 1.43 and 1.39 ms). Frame interval p95 was 7.6 and 7.3 ms (previously 6.8 and 6.9 ms). All seven timestamp self-tests passed, zero of 1,680 intervals over 16.67 ms. These timings exclude cold startup and close zoom. The 2550 × 1302 reproduction is visual evidence only.

**[follow-up]** On Earth 17 a separate turquoise strip appeared only during projection. The single colour sampled at each projection pole covered an entire leaf. The engine now exposes `LodSurfaceMesh.poleFanDirection` from the folded chord endpoints and the polar vertices' longitude and colatitude. Atlas uses this interpolated geographic direction for the surface colour, grid, solar elevation and ice. The closure still has no height displacement and approximates soil, snow and water. It does not reproduce the full settlement and river materials. The flat default for consumers that do not supply a pole colour is unchanged.

Both `node tools/world-atlas-check.cjs` and its `polar` variant passed again. In the Earth 17 halfway view the 80 × 7 px northern strip went from 560 turquoise pixels to zero. Inspected the halfway and flat crops. The 18 engine morph and 53 demo specs and the library build passed. Final warm repeat with pole shading had median GPU times of 1.53 and 1.54 ms and frame interval p95 of 7.2 and 6.7 ms on the two bends. Neither bend exceeded 16.67 ms. Across all 1,680 intervals one exceeded 16.67 ms on the stationary Atlas sphere. The test does not identify its cause. See `artifacts/094/coasts/fan-times.json` locally.

## 2026-12-26 - Authored relief on the shared Earth bake

**[action]** Added [selected-cell sculpting](../../projects/triangular-engine/lod-surface/README.md#sculpt-selected-voronoi-cells) to the existing pre-drainage hook. Paths use adjacent Voronoi centres and blend once at bends. Games can grade the result after river cuts. No default scene changed.

**[verification]** 32 headless specs and the library build passed. A local archive consumer rebuilt an Earth-radius k=8 sphere from seed 417, 250 cells, an 11-cell canyon, ridge and volcano. All 396,294 heights and river mask bytes repeated after JSON round-trip. The graded ground query returned 75 m. An empty recipe matched the original heights and drainage. This checks the outer surface only. It does not establish vehicle contact, visual quality or frame cost.

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
