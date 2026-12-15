---
type: EngineeringRecord
title: "Cylindrical coastline and planning view"
description: "Dated decisions, findings and evidence for Cylindrical coastline and planning view."
timestamp: 2026-12-15T00:00:00Z
tags: [engineering-records]
record_id: er-104
scope_history_schema: 1
plans:
  - /docs/plans/104_cylinder-coast.md
performance:
  - id: cylinder-coast-v1
    url: http://triangular-demo.localhost:4200/cylinder-coast?testSuite=cylinder-coast&testVersion=1&testProfile=headless-hardware&testRepetitions=1&testAutoStart=1
    status: functional-pass-timing-inconclusive
  - id: cylinder-coast-v2
    url: http://triangular-demo.localhost:4200/cylinder-coast?testSuite=cylinder-coast&testVersion=2&testProfile=headless-hardware&testRepetitions=1&testAutoStart=1
    status: functional-pass-timing-inconclusive
---

# Engineering Record 104: Cylindrical coastline and planning view

Plan: [PLAN-104](/docs/plans/104_cylinder-coast.md).

## 2026-12-15 — Starting

**Goal.** Open the coast into a planning rectangle while the habitat spins. The [demo](http://triangular-demo.localhost:4200/cylinder-coast) and [source](../../projects/demo-app/src/app/pages/cylinder-coast/) live outside the shared engine.

**Open decisions and assumptions.** See the current scoped review in [the plan](/docs/plans/104_cylinder-coast.md).

**Checks.** Run the colocated habitat spec with headless Karma. From the workspace root, run `node tools/cylinder-check.cjs` for the hub link, slider, pin, culling, instance and flight checks. Use `--suite` for the in-page runner. Reserve an exclusive machine slot for `--timing` and a separate one for the [video recipe](../../tools/scene-tests/cylinder-coast.video.mjs). Raw diagnostics go to `artifacts/cylinder-coast/<timestamp>/`.

## History

### 2026-12-15 · First fixture

- A location stores axial metres, signed distance around the rim, and inward altitude. Decrease curvature from 1/R to zero while preserving distance along sea level. At zero curvature the two ends of the map cut differ by exactly one circumference. The map keeps relief for planning. The camera rides with the wall. It rolls through the middle of the flight without taking a normal at the axis.
- Terrain uses a vertex shader. Rigid items use the corresponding projected origin and tangent basis. The yellow marker sits 450 reference metres above its pin. Click picking snaps to retained vertices in the flat view. Instanced roofs, buildings, rim segments and beacons share one draw. Objects spanning the cut, arbitrary mesh deformation, placement persistence and collision editing are outside this check.
- The deterministic 768 × 480 grid has 160 tiles. Interior spacing doubles on distant tiles. Both levels retain full edges and the same triangles near sea level. Culling uses a conservative arc-length bound expanded by peak relief. The all-coarse control disables culling. Sea height is clamped into the same mesh and depth is painted. There is no separate water renderer, atmosphere, cloud or lighting workload.
- A unit-mass Ribcage 0.10 node receives one step of impulse, matching the wall's tangential speed plus an inward throw. Inertial gravity is zero. The visible ball is enlarged. The probe relaunches when it reaches the reference radius. This is a flight check without a solid wall, friction, drag or terrain contacts. Resizing restarts the flight. Projection does not. The large fixture scales height, speed and spin in physical units with the same normalized mesh and instance count. It cannot establish the cost of filling 100 times the area at constant density.
- **Functional evidence.** Four ChromeHeadless specs passed for wrap, altitude and orthogonality, rotating coordinates, and topology. The second 1080p browser check moved the pin and kept its address after closing. It found zero in-view vertices in rejected tiles across seven projections at two camera poses. Maximum matrix placement error was 0.000044 px over 31,820 visible instance origins. This compares projected transforms to an independent arc formula, without reading shader pixels. Two worlds at each size produced equal state hashes sampled every ten steps over 900 steps. The first camera cropped the near lip halfway open and a beacon hid the ball. Reframing against both end arcs and moving the beacons addressed those findings.

### 2026-12-15 · Projection cost and agreement

The initial exclusive replay on headless Chrome and a GeForce RTX 3080 Laptop GPU used 1920 × 1080, pixel ratio 1, a development build based on 7581c34a, and 3,932 instances. Each window warmed for 45 frames and recorded 180 intervals. Across three repeats the median of update p95 values rose from 0.3 ms on the static map to 7.1 ms while unfolding. The initial implementation rebuilt every rigid transform when the slider moved. All 30 engine summaries flagged noise. Raw results are in `artifacts/cylinder-coast/1797361338675/runs.json`.

The revised path stores flat instance matrices and one arc address per instance. The vertex shader bends each building at its foundation and rotates the remaining local offset rigidly. The slider changes a uniform. Keep the matrix path for the CPU control. The browser suites [v1](http://triangular-demo.localhost:4200/cylinder-coast?testSuite=cylinder-coast&testVersion=1&testProfile=headless-hardware&testRepetitions=1&testAutoStart=1) and [v2](http://triangular-demo.localhost:4200/cylinder-coast?testSuite=cylinder-coast&testVersion=2&testProfile=headless-hardware&testRepetitions=1&testAutoStart=1) passed all four functional cases. Their timing verdicts were inconclusive because the power profile was unverified and the GPU was busy before launch. Use the full-window comparison separately.

Pixel check against the CPU control at 0%, 35%, 75% and 100% in Overview and Bay. A 1240 × 780 crop excludes the HUD. Hide the moving probe and count pixels differing by over 10 in any RGB channel. The first run failed at 75% with 267 pixels against a limit below 250. Reversed depth reduced that case to one. The final differences were 1, 4, 1, 0 in Overview and 1, 2, 3, 0 in Bay. Captures are under `artifacts/cylinder-coast/1797361748241/`. This compares rigid instances. Both draws use the same terrain shader.

### 2026-12-15 · Matched full-window replay

Same hardware and fixture, reversed depth on both paths. The second exclusive ticket ran 36 windows in one headless Chrome session. Raw rows in `artifacts/cylinder-coast/1797361915515/runs.json` store frame interval, habitat update, visible and fine tiles, terrain triangles and draws. The sweep is one complete opening and closing over 180 measured frames. The crossing also takes 180 frames in the harness, versus 16 seconds when played interactively.

All durations are milliseconds. Each column reports the median of three window statistics except worst, which is the single longest interval. Update covers the habitat logic inside the engine CPU time. CPU and GPU times overlap. A frame interval includes waiting for presentation.

| Size | View | Frame median | Frame p95 | Worst | Update p95 | Engine CPU p95 | GPU p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1× | Closed | 12.4 | 14.3 | 28.8 | 0.3 | 3.1 | 0.185 |
| 1× | Half | 12.5 | 13.7 | 20.3 | 0.3 | 2.5 | 0.180 |
| 1× | Flat | 12.5 | 13.9 | 18.0 | 0.3 | 2.6 | 0.197 |
| 1× | CPU sweep | 12.6 | 15.6 | 22.2 | 7.2 | 9.9 | 0.189 |
| 1× | GPU sweep | 12.5 | 14.5 | 20.2 | 0.3 | 3.2 | 0.188 |
| 1× | Crossing | 12.5 | 14.4 | 27.6 | 0.3 | 2.2 | 0.134 |
| 10× | Closed | 12.8 | 15.0 | 20.0 | 0.3 | 4.1 | 0.176 |
| 10× | Half | 12.5 | 14.5 | 18.5 | 0.3 | 3.5 | 0.178 |
| 10× | Flat | 12.6 | 14.5 | 19.8 | 0.3 | 3.9 | 0.194 |
| 10× | CPU sweep | 12.6 | 15.4 | 19.6 | 7.1 | 9.4 | 0.188 |
| 10× | GPU sweep | 12.5 | 14.1 | 17.9 | 0.3 | 3.0 | 0.187 |
| 10× | Crossing | 12.5 | 13.4 | 14.6 | 0.2 | 1.7 | 0.132 |

The GPU path removed the per-instance CPU update during motion. All six GPU sweeps reported 0.3 ms p95 for the update. The projection overview drew 160 coarse tiles, 331,518 terrain triangles and 165 draws. Crossing peaked at 41 fine tiles. GPU timer self-tests passed, but all 36 engine summaries were noisy and sampled machine CPU ranged from 28% to 91%. One closed window reached 23.1 ms p95. Treat this as a diagnostic baseline. It does not establish a stable frame rate, equal density at larger sizes, a production power profile, or a combined game budget. No cold-start, memory or streaming claim.

The [Stop Motion UI walkthrough recipe](../../tools/scene-tests/cylinder-coast.video.mjs) produced `artifacts/videos/cylinder-coast/run-ie4wLm/demo.mp4` separately. The 31.9 s clip shows unfolding, selecting a site, closing and the live throw. Checked the contact sheet, a frame during unfolding, transcript and non-silent AAC stream. Human appearance and speech review remain open.

**[debrief]** The map preserves the running throw and the GPU takes the repeated building transforms. [Listen (0:50)](file:///D:/code/triangular-workspace/artifacts/speech/er-104-debrief.m4a) · [WAV](file:///D:/code/triangular-workspace/artifacts/speech/er-104-debrief.wav)

<details><summary>Script</summary>

> As of December fifteenth, twenty twenty six, this is the first coastline experiment for an O'Neill cylinder. You can open the habitat into a rectangle, pick a spot, and fold it back up. The gold pin keeps its address. The pink ball follows the same Ribcage throw while the map opens. We checked that the simulation agreed at matching steps in two separate worlds. The biggest saving came from moving nearly four thousand building and rim transforms onto the graphics card. During unfolding, the slower updates went from just over seven milliseconds to about a third of a millisecond. Whole frames still had occasional hitches. The useful review now is whether placing a pin on the flat map feels natural. Next, test a building that straddles the cut. One thing to remember is that the larger habitat uses the same number of buildings. It tells us how the projection scales, but it cannot tell us what a fully populated city costs.

</details>

## 2026-12-15 — Dragging across the map cut

The new request adds a movable building spanning the map cut. Use **Dock** for a close view. **Overview** and **Flat map** show both selectable pieces together. The deliberately large 1,320 × 960 m hall has an orange roof that changes to turquoise on selection. **Reset dock** restores its starting address. The foundation follows the highest surrounding terrain sample with clearance for curvature. It can cross water and existing scenery, with no construction rules or overlap checks.

One persistent Ribcage world holds the throw and an attached eight-node, eighteen-beam frame. The first move resolves two vessels. Subsequent fixed steps rotate the pinned frame about the cylinder axis. Edits apply one rigid move around that axis with an axial and radial shift. The throw now repositions only its own vessel on relaunch. Switching physical size deliberately recreates the world. Spin is prescribed, so these results do not establish collision response, load transfer to the wall, or deformation.

Clip the hall's rectangular cross sections against the radial cut before projecting them. Both halves use the same building address. A pointer hit on either projected fragment retains its grab offset and intersects the corresponding altitude shell while dragging. Closed-wall movement wraps around the cylinder. An open view ignores the empty gap. The focused camera stays at its chosen site during a drag. Use **Dock** again to refocus. The picker tests the building triangles alone. Occlusion by other scenery and multi-building selection remain open.

**Checks.** Eight headless specs passed, including cached elevations across the cut. Run `node tools/cylinder-check.cjs --dock` for real browser input followed by paired fixed-step runs. The final browser check sampled 521 animation callbacks during the live unfold and dragged the closed frame, each map half independently and the half-open frame. The same world, selection and vessel survived the unfold. At both sizes the replay matched state hashes on all 2,600 steps, including four relocations and 13 projection round trips. All eight corners stayed within 0.000001 m of an independent rigid-frame calculation. All eighteen beams stayed intact. The throw relaunched three times at 1× and once at 10×. Raw evidence under `artifacts/cylinder-coast/1797363790637`. The original coast regression in `1797363803606` found no missing sampled vertices, 0.000044 px maximum origin error and at most three changed pixels in the instance comparison.

**Cost.** Use `node tools/cylinder-check.cjs --dock-cost` exclusively. The same 1920 × 1080 Chrome hardware setup uses 45 warm frames and 180 intervals per run. Compare overview folding with a separate focused closed-wall drag, injecting one move per frame after the initial grab. Input cost excludes first pick and browser event delivery. Values below are medians of three p95s in ms. The first version bent the dock on the CPU and evaluated terrain noise on each move. The second uses the terrain shader, projects a CPU copy on pick and reads existing mesh heights.

| Size | CPU sweep update before → after | Drag handler before → after | Final sweep interval | Final drag interval |
| --- | ---: | ---: | ---: | ---: |
| 1× | 1.0 → 0.4 | 3.0 → 1.6 | 7.0 | 6.6 |
| 10× | 1.1 → 0.3 | 2.5 → 1.3 | 7.0 | 6.4 |

Raw runs in `artifacts/cylinder-coast/1797363687838` and `1797363813503`. All 24 windows were noisy. Sampled CPU load differed (68–100% and 42–73%). The longest observed intervals were 177.9 ms and 27.1 ms respectively. One final GPU timer self-test failed on a stale readback. These results cannot attribute hitches or establish a stable game frame budget. No shared editor, physics package or environment changes.

The [narrated walkthrough](../../tools/scene-tests/cylinder-dock.video.mjs) produced `artifacts/videos/cylinder-dock/run-NqNOnW/demo.mp4` (25.9 s, HEVC and mono AAC). It shows dragging on the closed wall, moving from both map edges, then folding back together. Checked the contact sheet, transcript and non-silent audio levels. Human review is open.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
