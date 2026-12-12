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

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
