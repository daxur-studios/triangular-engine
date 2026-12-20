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

### 2026-12-20 · Thermal soaring preview

The Soar exercise samples a wall-fixed rising core and sinking ring in the aircraft's current tangent frame. Ribcage receives the sampled air velocity every six steps and computes aerodynamic forces on the flexible airframe. The launch instructor cuts power after gaining clearance. The optional coloured rings and arrows are diagnostic overlays that follow the map cut and unfolding.

The isolated app compiled successfully. The wind is uniform across the aircraft between samples; it does not yet model spatial gust loads on individual wings. The fixture uses the existing powered trainer with its engine off after launch. Sustained circling, measured climb performance and a dedicated sailplane remain open. The narrated preview recipe is `tools/scene-tests/cylinder-soaring.video.mjs`.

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

## 2026-12-15 — Landing and driving over a movable seam

**Try it.** On the [coastline](http://triangular-demo.localhost:4200/cylinder-coast), choose **Land again**, wait for **4/4 contacts**, then choose **Forward** and **Flat map**. The follow camera changes lips as the red shuttle crosses. Brake, switch to **Overview** and move **Seam**. **Center dock** puts the cut on the opposite side of the habitat. **Cut at dock** restores it through the building at its current address. **Reset dock** moves the building to the current cut. **Land again** resets just the shuttle, and the size switch restarts the world.

**Physics.** The dock now includes two 840 m rail beams anchored to its roof at 1×. A separate six-beam shuttle drops 19 m onto them. All dimensions scale together in the 10× fixture. The 17 nodes and 30 beams in the same Ribcage world form three vessels including the free probe. Spin is prescribed. Transport the dock and shuttle together about the cylinder axis each step, rotating the shuttle's relative velocities with them. Solve contact in the rotating frame with centrifugal and Coriolis terms. The free probe remains inertial and has no collision flags. A dock edit explicitly carries the shuttle. Changing the cut or projection sends no physics command.

The shuttle has four sliding shoes, a longitudinal motor, braking near both ends and damped lateral guides. The normal reaction comes from Ribcage sphere-to-beam contact. There is no height clamp. Count unique matching shoe and rail pairs within 1 mm using the solver's start-of-step gaps. Track every step after the first four-contact sample until an explicit relaunch. Pair presence measures contact geometry, not load. The first undamped guide lost contact after thousands of steps. Adding lateral damping kept the shuttle on the rails in a longer local check of 25,000 steps at each size including a second drop. This fixture does not model rolling tyres, free steering over a solid deck, load transfer to the habitat or inertial craft entering the rotating contact group.

**Projection.** A 0–360° offset moves the cut from its original location. Keep addresses in the physical frame and subtract the offset for display. Terrain straddling the cut shares an index range across two masked draws. Cull both pieces and choose the finer required detail. Instanced scenery uses complementary masks and shared transforms. The dock and shuttle clip against the radial plane at each height. Outside the cut, an offset uniform slides the intact building. Undo the shift when picking, dragging and placing the survey mark. A single marker or free probe switches edges at its centre. The follow camera deliberately switches edges with the shuttle centre.

**Checks.** Ten headless specs passed. Run `node tools/cylinder-check.cjs --rail` for a live browser landing, forward and reverse crossings while changing projection, moving the seam through six offsets and dragging from a shifted map. The browser preserved the same world, dock site and pin through the view changes, then moved the dock by about 253 m on an axial drag. Separately compare a projected and an unprojected world at every fixed step, including a relocation, 700 changes of projection and seam per size, and three crossings of the track midpoint. All 8,400 hashes matched their controls at each scale. Contact began at steps 130 and 407. No steps lost any of the four contacts after touchdown. The worst absolute solver gap was below 0.000001 m. Raw run in `artifacts/cylinder-coast/1797365712341`. The dock drag checks passed in `1797365494435`. The coast regression in `1797365712432` found zero missed sampled vertices and at most three different pixels between GPU and CPU instance crops with the default cut.

**Cost.** Run `node tools/cylinder-check.cjs --rail-cost` exclusively. Chrome headless WebGPU, RTX 3080 Laptop, 1920 × 1080 at DPR 1, 3,932 instances. Drive with the follow camera during a full unfold and return, then drive with the overview camera while unfolding and sweeping the seam around the entire circumference. Each window follows 45 warm frames. Numbers are medians of three p95 values from 180 intervals each, in milliseconds. The two camera modes show different amounts of terrain, so their difference cannot isolate the cost of clipping.

| Radius | Follow interval | Follow CPU update | Moving seam interval | Moving seam CPU update |
| --- | ---: | ---: | ---: | ---: |
| 3.2 km | 7.3 | 1.5 | 7.3 | 2.7 |
| 32 km | 7.3 | 1.3 | 8.9 | 2.8 |

All twelve timer checks passed and all windows were marked noisy. System CPU usage ranged from 36% to 86%. The longest interval was 18.0 ms. See `artifacts/cylinder-coast/1797365816089/runs.json`. No combined game performance claim.

The [shuttle walkthrough recipe](../../tools/scene-tests/cylinder-rail.video.mjs) produced `artifacts/videos/cylinder-rail/run-XJeRUD/demo.mp4` (34 s, 2.73 MB, HEVC and mono AAC). Reviewed the contact sheet and transcript, checked audio levels, and verified the final four-contact count with zero missed steps. Human review is open.

## 2026-12-15 — Free steering on Dock 01

The rover is the default. **Use rails** selects the previous experiment. The shared dock/probe world has nine nodes in rover mode. The eight attached corners remain one connected vessel. Ribcage 0.10 wheel units interact with terrain, so a second world runs in the co-rotating frame of that vessel at the same 60 Hz. Its 47 × 35 samples give a flat 1,320 × 960 m deck with a 30 m drop-off strip around it. This avoids an infinite driveable surface when the core extends the last sample. The lower level is a test boundary. There is no transfer to the landscape, reaction force on the pinned building or damage model. Moving the building carries the whole local simulation. Only explicit re-landing restores the rover save.

Four actual wheel units use suspension, front steering and separate spin drives. Positive drive follows the nose. Steering angles and wheel speeds account for the different turning radii. The body is rigid for this experiment. The 10× case scales lengths, masses and torque by 10, 10 and 100 respectively and speed by √10. This is a similar fixture for projection tests. Centrifugal and Coriolis forces use physical coordinates and node velocities estimated over one fixed step. The view inputs never reach the solver.

Measure the hub height minus the rolling radius projected onto the deck normal, taking wheel tilt from the simulated axle. The HUD counts wheels inside the deck within 15 mm at 1× and 150 mm at 10×. This is a geometric measure. Ribcage exposes no per-wheel normal impulse here. An early reverse braking test lifted a wheel even with a fixed view. Capping brake torque at the drive limit and smoothing steering under load improved contact. There is no height clamp or lateral guide.

The renderer uses the five body transforms, including spin and suspension. Each vertex gets a continuous wall address. Two masks split the single mesh across the moving cut when needed. The camera follows the chassis centre onto the other lip. The split itself is visible in planning mode.

Run `node tools/cylinder-check.cjs --rover` in the functional GPU queue. Chrome drove with W and A, then reversed using the buttons and steering slider, moving the cut while opening and closing the map. The camera changed edges. No vehicle or world replacement occurred. The largest live clearance error was 0.0071 mm. The world queries sampled 5,785 points across each roof and a lower point outside every side. Screenshots are in `artifacts/cylinder-coast/1797367558672`.

Two synchronized replays per scale moved the building once and compared the combined dock and rover hashes on **every** step. Only one replay changed the projection. Angles are headings relative to the dock's X axis at crossings of its local centre line. The separate moving-cut test includes repeatedly placing the cut through the chassis. The two runs at each scale agreed, with zero steps outside tolerance after touchdown.

| Scale | Paired steps | Projection changes | Split samples | Crossing headings | Peak absolute tyre clearance |
| --- | ---: | ---: | ---: | --- | ---: |
| 1× | 2,250 | 225 | 58 | +33.1°, −30.3° | 4.17 mm |
| 10× | 7,116 | 712 | 180 | +33.2°, −30.3° | 44.71 mm |

### Rover frame costs

The exclusive `--rover-cost` check recorded 12 windows at 1920 × 1080 and DPR 1 in hardware Chrome on an RTX 3080 Laptop GPU. Each window had 45 warmup frames and 180 measured frames with steering and a full morph round trip. The second view also sweeps the cut through 360°. Values are the medians of three p95s, in milliseconds. The view changes as well as the seam, so these numbers cannot isolate the cost of moving the cut.

| Scale | Follow frame interval | Follow CPU update | Moving seam in overview, frame interval | Moving seam in overview, CPU update |
| --- | ---: | ---: | ---: | ---: |
| 1× | 7.0 | 1.2 | 7.8 | 2.9 |
| 10× | 7.2 | 1.3 | 8.7 | 2.9 |

All twelve timer checks passed. All windows were marked noisy. Peak frame interval was 16.5 ms and system CPU ranged from 24% to 70%. The measurement predates a reduction in control padding to leave room to grab the lower map edge. See `artifacts/cylinder-coast/1797367723603/runs.json`. No representative game load was present.

All eleven headless specs passed. The extra steering row initially intercepted the lower map grab. With reduced padding the dock test passed both lips and all 2,600 paired steps at each scale. The rail test retained four pairs on all post-landing steps in the original two 8,400-step runs repeated with **Use rails**. The [narrated rover walkthrough](../../tools/scene-tests/cylinder-rover.video.mjs) produced `artifacts/videos/cylinder-rover/run-84Vija/demo.mp4` (32.1 s, 2.18 MB, HEVC, mono AAC). Checked the contact sheet, transcript and audio levels, and asserted tyre clearance at the end.

### Native frame compatibility

The installed 0.10.0 TypeScript and packaged WASM lack `stepInFrame` and `rc_frame_step`. A separate local Node experiment used the development TypeScript source and its release WASM. It removed the local planet and manual force loop, kept drive commands and called `world.stepInFrame` with a pivot at [0, (radius − site height − roof) × scale, 0], angular velocity [−ω, 0, 0], zero residual and zero angular acceleration. Never apply both fields. The rail experiment has a different coordinate system.

On the same steering schedule, paired native-frame hashes agreed at every step with and without a CPU projection of the five body centres. Touchdown indices were 49 and 157, peak tyre clearance errors were 4.13 and 44.60 mm and no step exceeded tolerance. This checked the prototype in isolation, without a browser rendering run on that version. The live demo keeps the installed package. Once both package and WASM expose frame stepping, replace the manual field, rerun the browser checks and account for host-owned frame history when loading a save.

### 2026-12-15 — Shared frame trial in an isolated Angular build

The trial uses the local Ribcage package build with `World.stepInFrame` and its matching WASM. The probe and the pinned dock stay in the inertial world. One roof-relative world holds either the steerable rover and terrain or the pinned rail pair and sliding carriage. The rail ends follow the roof through the frame transform. They no longer share beam connections with the inertial building, so this arrangement assumes a rigid dock and provides no structural feedback from the track. The shuttle controller supplies a lateral guide, drive and speed feedback for holding at rest. The frame supplies all spin forces for either vehicle.

The standalone Angular page passed headless browser controls, seam changes and paired fixed-step replays at 1× and 10×. Rover tyre clearance peaked at 4.13 and 44.60 mm over 9,366 paired steps with zero losses. The shuttle retained four contacts after touchdown through three crossings per size over 16,800 paired steps. Moving the dock retained its vessel identity over 5,200 paired steps. The projection pairs matched at every step within each run. Separate Node and Chrome rover runs ended with different deck hashes, so this does not establish cross-runtime replay. A Node check also held Forward against the rail stop for two simulated minutes per size without losing contact. These are functional checks only.

The local candidate and browser logs are under `artifacts/cylinder-coast/shared-frame/`. The six-file `consolidate.patch` passed `git apply --check`. The local archive is `ignore/packages/daxur-studios-ribcage-0.20.0-2f959bf8.tgz`. The shared app still uses 0.10 at the time of this trial.

### 2026-12-15 — Shared demo on Ribcage 0.20.0 and steering replay

The shared app now pins the local archive above in both npm files. Restore the ignored snapshot on a fresh checkout. The package and its matching WASM provide the moving frame for both rover and shuttle. The two worlds, pinned rails and rigid dock assumption from the trial still apply. Reloading the deck restores its initial state and resets the vehicle controller. Subsequent steps supply the frame field again. The hash pair covers the two physics worlds, while the host still owns the controller, the frame inputs and their history.

A trace using one JS bundle and one WASM binary reproduced the original deck mismatch on step 352 at 1× and 1,108 at 10× (counting from one). Previous hashes, speed and forward vectors agreed. On the first divergent step at 1×, identical steering inputs produced 0.018978097222034113 radians in Node and 0.01897809722203411 in Chrome. Replacing just the steering angle in the original fixture eliminated both mismatches. The controller now uses the half-angle identity with a bounded arctangent series and computes the wheel speed factor with the same square-root length. There is no tolerance or rounding in the hash comparison.

The shared page passed the updated `node tools/cylinder-check.cjs --rover` check. It feeds the same inputs through a Node replay, a fixed browser world and a reprojected browser world. Both physics hashes matched on all 9,366 steps. At 1× and 10× respectively, tyre clearance errors peaked at 4.13 and 44.60 mm with zero missed contacts after landing. This covers manual driving on the deck and moving the dock. It does not cover automatic driving around the cylinder. The eleven habitat specs passed in headless Chrome. Ribcage Lab served the exact installed WASM, staged at step 499 and reached upper-stage burnout at step 2,748. Both stages stayed framed at the sampled camera checks.

The live rail and dock checks also passed at both scales. The rail shuttle retained all four contacts over six crossings in 16,800 steps, and the dock vessel kept its identity over 5,200 steps. An installed-package Node check reproduced both browser end hashes for each vehicle, held the rail end for two simulated minutes per size, and restored four contacts after each reset. After 24 simulated seconds of braking, the rover still reported about 0.013 m/s forward speed at both scales. The shuttle settled below 0.000001 m/s.

## 2026-12-15 — Full turn over the coast

**Drive lap** lands the rover and steers it down the central ramp. Steering or driving manually cancels guidance. The controller aims 110 reference metres ahead and uses the same steering servos, speed limits and wheel motors as the driver. It brakes after the first 360° of net travel from touchdown. The optional **20× lap** setting caps catch-up at 32 fixed steps per render, so it can run slower on a busy machine. The normal setting keeps its four-step cap.

### Surface and frame

The water channels cut across the route. Grade a narrow strip of the existing fine coast grid, smoothing the sampled centreline over four passes, raising crossings above water, and easing into the physical roof tangent from either direction. The shoulders blend back to the original coast by 380 reference metres either side. The grade follows the dock when edited. Keep the unmodified grid for choosing a foundation height. Omit decorative buildings along the earthwork. Render the stripe pattern from the original wall coordinates.

The vehicle world uses one 60 Hz Ribcage stepInFrame call per tick. In local metres the pivot is at [0, (radius − site height − roof) × scale, 0], with angular velocity [−ω, 0, 0] and zero residual and angular acceleration. There are no host-applied spin forces. Near a roof edge, replace the full apron heightfield with an 88 m square moving window sampled at 2 m spacing at 1×. Intersect the fine coast triangles in the current tangent basis, including the diagonal inside each quad. Refresh after 24 m of motion on either axis and whenever the basis changes. The 10× fixture scales all lengths together.

The 48 sectors share a continuous station counter. Keep a single basis over the dock and ramps near the deck edges. Between sectors, rotate the same connected craft and velocities around the cylinder axis using sendMove and express the next terrain window in that basis. The display cut, slider, camera and rendering detail never enter the step. A future mid-lap save needs the host's station, terrain window, site and controller state in addition to the Ribcage save.

### Evidence

The initial 2,200 m descent exceeded the existing 150 mm clearance threshold on one step at 10× (150.16 mm). Lengthen the transition to 2,700 reference metres. Keep the 15 mm × scale threshold. Clearance measures the rolling circle projected against the Ribcage ground plane under each hub. It is a geometric check. The public API does not report tyre loads.

Run `node tools/cylinder-check.cjs --lap` through the shared queue. In headless Chrome, compare paired physics runs with a fixed view and with projection updates every 60 steps, on each basis change and throughout braking. Force a cut through the rover on every fourth update. The replay advances fixed steps in batches and exercises mesh updates without rasterizing every step. The live input check separately opens the map while driving, moves the cut and takes over with A, then brakes on the coast.

| Size | Steps to rest below 0.1 m/s | Steps away from deck | Basis changes | Hash comparisons | Split views | Peak tyre gap | Missed steps after landing |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1× | 47,473 | 44,475 | 46 | 1,228 | 311 | 11.42 mm | 0 |
| 10× | 150,052 | 140,574 | 46 | 3,780 | 969 | 123.45 mm | 0 |

All sampled dock and vehicle hashes agreed within Chrome. The rover returned with four wheels down at 361.68° on both sizes, including braking distance. Peak step travel was 0.479 and 0.152 reference metres or less. Results and stills before the marking pass are in `artifacts/cylinder-coast/terrain-lap.log` and `artifacts/cylinder-coast/1797374163393/`.

The full-lap gate covers the original dock site. Steep natural slopes, other dock placements, jumps off the unprotected edges and cross-runtime hash parity on the circuit are outside this result. The contact grid approximates the triangles between samples. The old water surface is still a solid height clamp outside the raised crossings. Buildings and rim walls have no vehicle collision. Editing the dock carries its local world with it and can change ground under a moving vehicle.

### Frame cost on the descent

The post-marking live takeover check passed in Chrome (`--lap-live`, stills in `artifacts/cylinder-coast/1797374442670/`). All 14 headless habitat specs passed, including independent samples of the original terrain 750 reference metres off the centreline, travelling both ways. The shared demo build succeeded.

Exclusive `node tools/cylinder-check.cjs --lap-cost` run on Chrome WebGPU, RTX 3080 Laptop GPU, 1920 × 1080, DPR 1. Begin on the descent after 1,150 reference metres of progress and drive at normal simulation speed. Each window warms 45 frames then samples 180 frames through a full projection sweep. Median of three p95 measurements, milliseconds:

| View | 1× interval | 1× CPU update | 10× interval | 10× CPU update |
| --- | ---: | ---: | ---: | ---: |
| Follow rover | 7.4 | 1.4 | 7.1 | 1.2 |
| Overview and moving seam | 8.1 | 3.2 | 8.0 | 2.8 |

All 12 GPU timer checks passed. The sampler marked all windows noisy. Machine CPU was 26–89% and the worst frame interval was 15.1 ms. These are short provisional windows. They do not measure every sector handoff, accelerated playback or a populated game. Raw samples are in `artifacts/cylinder-coast/1797374692923/runs.json`.

The 54.4 second [narrated full turn](../../artifacts/videos/cylinder-lap/run-jfG0vK/demo.mp4) uses `tools/scene-tests/cylinder-lap.video.mjs` with local Kokoro speech. Recording is continuous. It runs the small fixture in real time on the dock and uses the demo's 20× simulation control for the circuit. The final check required a full turn, the original deck, four wheels within tolerance, zero missed contact steps after landing and speed below 0.15 m/s.

## 2026-12-15 — Replaying a full turn in Node and Chrome

The first assisted steering commands diverged on step 51 at 1× and step 162 at 10×. Both runtimes had identical physics going into those steps. Converting the forward vector and the target to angles gave slightly different servo targets. Pure pursuit now uses the cross product in the local tangent plane. The camera still gets a heading angle.

Two other sources were independent of steering. A sweep of the circuit found different height bits in five of 608 contact windows at each scale. Relaunches of the inertial probe could also differ by a bit in the direction vector. Snap terrain to a millionth of a reference metre before scaling and round the launch direction components to twelve decimal places. The same sweep then matched across all windows and 71 sampled launches at each size. No rounding is applied to the resulting state hashes.

Run `node tools/cylinder-check.cjs --lap` in the functional GPU queue. Node and two Chrome simulations each enable assist once and independently calculate every input through braking. Compare both Ribcage world hashes at every fixed step, including steps where a Chrome simulation updates the map and moves the cut. The shorter `--lap-live` option checks manual takeover only.

Local Ribcage 0.20.0, Node 22.23.2 and headless Chrome 158, original dock, 60 Hz. The first attempt lost the tab during a live rebuild. The replay checks now isolate their tabs from the live reload socket. The repeat passed with zero differing steps, including the return to the apron, and zero missed wheel contacts after landing.

| Size | Matching steps | Frame changes | Split views | Final speed (m/s) | Final dock / rover hash |
| --- | ---: | ---: | ---: | ---: | --- |
| 1× | 47,473 | 46 | 311 | 0.0685 | `8b8f56bedf8794b4/2e6518425197ee68` |
| 10× | 150,052 | 46 | 969 | 0.0905 | `96d0e6535d214205/1a96eecd5469f91` |

Both reached 361.68° including braking. The separate `--rover` deck replay passed 9,366 steps. Its vehicle hashes were unchanged while probe rounding updated the inertial hashes. Logs are in `artifacts/cylinder-coast/shared-frame/{lap-determinism,rover-regression}.log`. These checks cover the two world hashes. They do not serialize controller state, test mid-lap restores or guarantee other inputs and runtimes.

## 2026-12-15 — Planet layers on the inside wall

Open the [grove](http://triangular-demo.localhost:4200/cylinder-coast?grove) and compare with the [bare fixture](http://triangular-demo.localhost:4200/cylinder-coast?bare). These are display changes. The rendered terrain and the vehicle still read the same graded grid.

- Terrain uses `PlanetSurfaceMaterial.setStageOverride`, the existing wall bend and fragment cut, the stock macro variation layer in physical coordinates and the original height palette. The original material stays available for comparison. The planet showcase and this fixture now call one [shelf colour function](../../projects/demo-app/src/app/pages/planet-showcase/shelf-water.ts). The cylinder supplies signed bed elevation, periodic wave coordinates and the inward local light. Waves change shading only. The water toggle returns to the original painted sea. No wave displacement, shoreline simulation or buoyancy.
- [Woodland](../../projects/demo-app/src/app/pages/cylinder-coast/woodland.ts) uses the showcase's tree parts and pigments. Seed 913 gives 55,144 candidate trees before clearances. The same positions feed a premultiplied, mipmapped 4096 × 2560 RGBA map (40 MiB base, about 53 MiB with mips) and groups of instanced trunks and crowns. Fine triangle interpolation places the roots. Nearby footprints serve as contact shade. From 900 to 1550 reference metres, crowns shrink into the painted canopy. The CPU submits conservative neighbouring groups, so the counter includes masked or offscreen trees. The map and meshes both clear the dock and earthworks. The trees are visual only.
- [Weather](../../projects/demo-app/src/app/pages/cylinder-coast/weather.ts) uses the engine Earth profile and reference integrator to cache a 32 × 32 angular daylight table. Interior haze uses sampled RGB extinction with a constant density approximation. The open ends show daylight when viewed from inside. This does not model a sealed end cap or multiple scattering between the walls. A local light towards the axis is fixed in the habitat frame.
- One engine `CloudVolume` bakes 80³ density and 40³ optical depth. Staggered banks reuse that shape at differing optical strengths. The ray marcher inverts the displayed bend inside each box and clips samples against the moving cut. Optical depth at the underside shades terrain, water and trees. This deliberately avoids rebuilding sphere-shaped froxels while editing. Static weather, repeated shapes and the depth test on the back of the proxy box are limitations. No moving sun, individual building shadows or cloud evolution. Both sizes still use reference metres for rendering.

### Visual and functional checks

All 16 headless cylinder specs passed. Run `node tools/cylinder-check.cjs --layers --lap-live --showcase` through the functional GPU queue. The WebGPU run at `artifacts/cylinder-coast/1797378538244` captured the shore, opposite wall, daylight, moving cut through the trees, planning view, rover and the populated planet after the shared water change. The grove submitted 2,126 candidate instances, the overview zero. The painted and modelled grove differed at 79,016 pixels in the central crop. Toggling the clouds on the map changed 27,420. These are smoke checks for visible differences, not visual approval or correspondence to the metre. The cloud density and lighting each baked once through the view changes. Manual takeover on the coast retained the same world with four tyre contacts and zero recorded losses. This run covers a partial lap with graphics. The earlier full-turn tests cover physics separately.

### Combined frame cost

Run `node tools/cylinder-check.cjs --lap-cost --compare-layers` in the exclusive queue. Development host in headless Chrome, WebGPU on RTX 3080 Laptop, 1920 × 1080, DPR 1. On each descent compare the full stack to the original painted fixture with the same rover and route. Start measuring after 45 warm frames. Repeat each 180-frame round trip three times, reversing the order for the middle repetition. The rover continues moving between windows. The follow view changes projection while the overview also sweeps the cut. Times below are medians of three p95 values in milliseconds.

| Size | View | Bare interval | Layers interval | Bare GPU | Layers GPU |
| --- | --- | ---: | ---: | ---: | ---: |
| 1× | Follow | 7.0 | 7.1 | 0.15 | 0.67 |
| 1× | Overview and seam | 7.7 | 9.9 | 0.34 | 1.06 |
| 10× | Follow | 7.5 | 7.2 | 0.16 | 0.81 |
| 10× | Overview and seam | 8.6 | 10.2 | 0.32 | 1.13 |

All 24 checks of the GPU timers passed. All 24 windows were noisy, with system CPU between 23% and 100%. The worst interval with layers was 20.6 ms. The small reversal on the larger rover is within run variability. These are provisional render intervals and GPU pass costs. They do not establish displayed frame rate, startup cost, worst-case cloud fill or room for a full game. Raw samples in `artifacts/cylinder-coast/1797378491279/runs.json`.

The extra `node tools/cylinder-check.cjs --sky-cost` run used the same fixture and sampling schedule at 1×, with a stationary rover and three unfolding views. Median p95 GPU time was 1.82 ms at Grove, 3.30 ms at Look up and 0.63 ms at Look up with clouds and their shadows disabled. Corresponding frame intervals were 9.3, 11.7 and 12.2 ms. All nine timer checks passed but all nine windows were noisy, including a 24.8 ms hitch while looking up. The GPU measurements indicate a reason to optimise cloud rendering before increasing coverage. Raw samples in `artifacts/cylinder-coast/1797379056985/runs.json`.

The [46-second walkthrough](../../artifacts/videos/cylinder-layers/run-srZpmM/walkthrough.mp4) compares paint and models, looks across the habitat, unfolds to the daylight sky, compares the two shores and moves the seam. Capture with `tools/scene-tests/cylinder-layers.video.mjs` using local Kokoro. The playback copy is H.264 with AAC audio.

## 2026-12-16 — Resuming the rover across runtimes

The first 1× run matched both physics hashes through step 23,705. The two Ribcage save buffers also matched byte for byte. Comparing the complete JSON checkpoints exposed a one-bit difference in the driver's lap origin from `Math.atan2` at landing. Both scales showed this difference. The odometer now uses a nanometre grid in reference metres for the origin and finish decision. Body positions, velocities and hashes retain full precision.

`Flight.saveRover()` captures the inertial and deck worlds, dock site, scale, clock remainder, probe launch tick, driver inputs, steering filter, contact history, lap origin and current terrain window. `Flight.restoreRover(core, saved)` builds a new rover flight and reads the pose without advancing or counting another contact step. The terrain heights come from the deck save. The window centre determines when the next edit is due.

The functional GPU check `node tools/cylinder-check.cjs --lap` saves at the first tick crossing 180° of travel. Node restores from JSON. Chrome independently produces a checkpoint for exact comparison and loads the Node JSON. Each resumed simulation runs beside its uninterrupted reference through braking. The check compares both world hashes at load and every remaining tick, then compares the complete final saves within each runtime.

Both scales passed with the original dock and local Ribcage 0.20.0. The halfway JSON matched byte for byte. All 98,851 post-load ticks matched in each runtime. Both rovers docked with four wheel contacts, zero losses and the same final hashes as the uninterrupted runs on 15 December.

| Scale | Saved step | JSON bytes | Resumed steps | Halfway dock / rover hash | Final dock / rover hash |
| --- | ---: | ---: | ---: | --- | --- |
| 1× | 23,705 | 153,959 | 23,768 | `c5bc571f84c15edd/e7b039a8893ac1c` | `8b8f56bedf8794b4/2e6518425197ee68` |
| 10× | 74,969 | 153,258 | 75,083 | `e180ecd4bfda9aa5/daf54412038e0706` | `96d0e6535d214205/1a96eecd5469f91` |

Local evidence in `artifacts/cylinder-coast/shared-frame/restore-lap.log`. A separate Node check at both scales matched 2,000 variable-duration updates after loading with a fractional step pending. These are same-build, moving-rover checkpoints. The rail shuttle, sleeping islands, display controls and storage across releases are outside this check.

## 2026-12-16 — Cloud cost and complete rendered laps

The [inside view](http://triangular-demo.localhost:4200/cylinder-coast?grove) now mixes cumulus, tall columns, streaks and broken banks. Use **Look up**, **Flat map**, **Overview**, then sweep the cut. Each profile has an independent density seed, frequency, extent and base threshold. Mirroring in the circumferential direction preserves the light direction. The four GPU bakes run once per scene. A single 128² RGBA texture caches the light depth at their common lower plane. The surface shader chooses one channel per cell. This trades startup work and memory for cheaper shadow sampling. Clouds remain static under a steady local light.

The ray marcher now bounds the region containing density instead of sampling the full rectangular volume. The vertical reach accounts for curvature and trilinear filtering. Short chords through the corners take fewer steps and distant banks use a smaller sample budget. The control uses the same four profiles with the old wide boxes and 26 or 12 samples. Both paths invert the bend and clip against the same map cut.

### Cloud checks

- `node tools/cylinder-check.cjs --layers --lap-live --quick --clouds` in the headless hardware lane. Control and optimised views matched within mean absolute channel differences of 0.264, 0.142 and 0.030 on a 0–255 scale, at 0%, 50% and 100% unfolded. Under 0.04% of channels differed by more than 20 in any view. The 1140 × 615 crop excludes controls. Wave animation and the moving probe were hidden for the comparisons. This tests visible changes at those poses, not temporal flicker. All four density and light counters stayed at one. Captures in `artifacts/cylinder-coast/1797380543585`. All 19 headless specs passed, including cloud containment through six bends.
- `node tools/cylinder-check.cjs --cloud-cost` in the exclusive queue. Headless WebGPU, RTX 3080 Laptop, 1920 × 1080 DPR 1, stationary rover, camera looking up through a round trip. Three windows per variant, 45 warm and 180 measured frames apiece, reversing control and optimised order in the second repetition. Median p95 GPU pass times were 2.48 ms control, 1.82 ms optimised (26.5% lower) and 1.21 ms clouds off. The corresponding median p95 render intervals were 18.0, 16.1 and 17.9 ms. The isolated original single-shape run recorded 3.10 ms GPU. Use the paired four-shape comparison for the optimisation claim. All timer checks passed. All intervals were noisy. Raw results in `artifacts/cylinder-coast/1797380572312/runs.json` and original `1797380359482/runs.json`.

### Complete turns

Run `node tools/cylinder-check.cjs --full-lap` and then add `--large` for the larger habitat. Each is an independent exclusive run, no capture. The rover camera stays attached. Air, water, trees in automatic detail, terrain, shadows and clouds stay enabled. Their visible coverage changes with the camera. Every rendered frame advances the projection along a 300-frame round trip and moves the cut in the opposite direction to travel, once per 247 frames. The engine samples frame intervals from the drop until braking below 0.1 m/s. Three 300-frame windows at 15°, 120° and 245° use normal speed. Travel between them uses up to 20× acceleration with unchanged fixed steps, and braking returns to normal speed. The 15 mm tyre clearance criterion scales with the fixture. It measures geometry at every simulation step after touchdown, not contact impulses.

| Radius | Physics steps | Frames | Round trips | Seam sweeps | Median interval | p95 interval | Normal coast p95 | GPU p95 | Worst |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 3.2 km | 47,473 | 8,044 | 26 | 32 | 6.2 ms | 8.3 ms | 7.5 ms | 0.73 ms | 21.2 ms |
| 32 km | 150,052 | 18,243 | 60 | 73 | 7.8 ms | 12.8 ms | 11.6 ms | 0.83 ms | 73.0 ms |

Both runs changed local frame 46 times and braked at 361.68° with one rover vessel, four tyres within tolerance and zero lost steps since landing. Peak gaps were 11.42 and 123.45 mm against limits of 15 and 150 mm respectively. No cloud rebakes. Both timer checks passed, both runs marked noisy. The 900 normal-speed coast frames per run included zero and three intervals over 16.67 ms. Across the entire runs, including acceleration and braking, three and 226 intervals exceeded that threshold. The larger run's 73 ms peak was on the dock during braking at 360.72°, with no secondary rover draw. The longest interval over terrain was 63.4 ms at 177.33°. The logs do not isolate the cause of those stalls.

Raw traces under `artifacts/cylinder-coast/` are `1797380655673/lap.json` and `1797380799644/lap.json`. Read `columns` for row names. The split flag counts frames needing the second rover mesh, including those with the rover entirely on that side. It does not count separate crossing events. The 51.1 and 151.5 second runs include normal-speed braking, UI updates and fixed-step catch-up. These are headless render intervals on the same adapter as the cloud comparison. They exclude cold startup and do not measure physical display cadence. A separate recording uses manual camera and slider changes.

Watch the [67-second drive](../../artifacts/videos/cylinder-weather/run-QcZEGK/walkthrough.mp4) for the cloud views, descent, moving seam and return. The Stop Motion UI recipe is `tools/scene-tests/cylinder-weather.video.mjs`. The playback copy uses H.264 and AAC. The status of the recording is separate from performance measurements.

The separate `--rover` manual driving check passed at both scales and all 19 habitat specs passed. Karma warned that headless Chrome was slow to shut down after reporting success. See `restore-rover.log` and `restore-spec.log` alongside the lap log.

**[debrief]** Cloud cost and completed laps at both sizes. [Listen (0:57)](file:///D:/code/triangular-workspace/artifacts/speech/er-104-clouds-2026-12-16.m4a) · [WAV](file:///D:/code/triangular-workspace/artifacts/speech/er-104-clouds-2026-12-16.wav)

<details><summary>Script</summary>

> As of December sixteenth, twenty twenty six, this experiment checks whether the spinning habitat can open into a map without interrupting a drive around the wall. We added four different cloud shapes and tightened the region the renderer has to search. Looking up through the same weather took about twenty seven percent less graphics processor time. The rover returned to the dock on both sizes of cylinder. Every wheel stayed within its contact tolerance after landing. The remaining visual question is whether the tall clouds and broken patches look varied enough from inside the habitat. Next, investigate the occasional long frames on the larger cylinder. The worst took seventy three milliseconds during braking. One detail is easy to miss. Most of each trip ran with accelerated physics. We also measured three normal speed stretches while moving the seam and opening and closing the map. The simulation still used sixty fixed steps per simulated second throughout.

</details>

### Optional daylight through the unroll, 16 December 2026

[WorldAtmosphere](../../projects/triangular-engine/atmosphere/README.md) supplies moving solar elevation in wall coordinates and a shared analytic scattering model. One cycle takes 60 seconds. The axial displacement of the dawn and dusk boundary is sinusoidal with amplitude 0.55 radians of solar phase. One circuit around the cylinder is exactly one period. Changing the cut and opening into the flat map both preserve addresses. The sky reads the local sun rotated into the bent frame. Terrain, water, trees, town and cloud colour use geographic time. The density, internal shading and projected shadows of the cloud volumes stay baked in the original light direction. Vehicle and dock debug colours are separate. No changes to flight or contact simulation.

The [browser check](../../tools/world-air-check.cjs) covers the Grove, moving the cut, intermediate bends and reversing while time advances. At 12, 18 and 0 hours the central 440 by 240 crop at the Grove averaged 126, 45 and 19 RGB bytes respectively. Reviewed the cylinder, three intermediate poses and the open map. The bright road and cloud bands on the overhead map remain visible.

Separate isolated headless Chrome WebGPU comparison on NVIDIA Ampere at 1440 by 810, 3.2 km radius, clouds and trees on. Fixed, cycling, cycling, fixed. Each pose had 80 warmup frames and 240 measured intervals. All 12 GPU self-tests passed and none of 2,880 intervals exceeded 16.67 ms. This is scene cost, including rendering and simulation. The first fixed Grove GPU median is unusually low. The test now allows another two seconds at page startup.

| View | Fixed median GPU ms | Moving median GPU ms | Moving p95 frame ms |
| --- | --- | --- | --- |
| Grove | 0.39, 0.67 | 0.69, 0.71 | 6.8, 6.9 |
| Unroll and return | 0.62, 0.69 | 0.71, 0.66 | 7.4, 6.7 |
| Open | 0.97, 0.99 | 0.99, 0.89 | 6.6, 6.6 |

Run `node tools/world-air-check.cjs time` through the machine's test queue. Local data in `artifacts/094/sun/worlds/timing.json`. The initial plane sample failed a timing self-test. See [ER 049](049_morphing_planet_atmosphere.md) for that separate result. The larger cylinder, actual display cadence and cold compilation cost were outside this check.

### Keeping air inside the unrolling habitat, 16 December 2026

Reproduced a blue backdrop with the camera at approximately (16650, 3200, −4608) m. The previous method faded the entire sky with distance from the camera to the wall and added haze over the vacuum leg of long rays. [HabitatAirVolume](../../projects/triangular-engine/atmosphere/habitat-air-volume.ts) now clips each ray against both axial ends, the outer disk, the ceiling and the two unroll lips. Wide arcs use the union of the lip half-spaces. The flat limit uses linear slab intersections. The background draws on the back faces of a box fitted to the changing bounds. The analytic volume determines coverage inside the box. No per-pixel volume march was added for air.

The original wall address drives the solar clock. Wall, water, houses, trees, clouds, dock, shuttle and rover use the clipped air distance with the same strength setting. Roofs and trees on the underside of a cut-away wall follow the supporting wall's visibility. The survey rim remains visible. The habitat still has an open cutaway, with no opaque outer hull. A mean-distance sky sample approximates the light through both pieces of a split ray. The axis has a diffuse fill and open-map sky fades to preserve the planning view. Cloud interiors and ground shadow footprints keep the existing directional bake.

`node tools/world-air-check.cjs` checks near and far exterior views against zero scattering at fixed time. In the same 110 × 100 px empty-space crop the mean absolute RGB change was exactly 0 in both. A 195 × 85 px interior crop changed by 26.55 and 12.94 byte levels. Inspected the end, grove, dock, rover, both map lips, changed seam and intermediate bends. [ER 049](049_morphing_planet_atmosphere.md) describes the shared table, plane outlier and test protocol.

Isolated moving-clock comparison, median whole-scene GPU ms and p95 frame intervals in ms. Two 240-interval windows per row per version, 3.2 km radius, trees and clouds on, WebGPU on NVIDIA Ampere, 1440 × 810. Original and second-pass data under `artifacts/094/sun/`. This second pass precedes applying the object material to the dock and vehicles.

| View | Original GPU | Clipped GPU | Clipped p95 |
| --- | --- | --- | --- |
| Grove | 0.61–0.68 | 0.66–0.71 | 6.9–7.1 |
| Outside rim | 0.94–0.97 | 1.00 | 7.7–8.0 |
| Far | 0.39–0.43 | 0.44–0.47 | 7.5–7.9 |
| Unroll and return | 0.62–0.69 | 0.62–0.67 | 6.9–7.9 |
| Flat | 0.92–0.95 | 0.94–0.98 | 6.7–6.9 |

No cylinder interval exceeded 16.67 ms in 4,800 intervals per run including fixed light. The new view costs a little more GPU time near the rim. No claim for larger habitats, cold shader compilation, mobile devices or physical display cadence.

The final isolated run includes the dock and vehicle materials. All GPU checks passed, with zero intervals over 16.67 ms among 4,800. Moving-clock median GPU / p95 interval in ms was 0.68–0.73 / 6.9–7.1 in the grove, 0.95–1.05 / 6.8–7.4 just outside, 0.42–0.45 / 6.8–7.1 far away, 0.62–0.68 / 6.8 while unrolling and 0.99–1.01 / 6.7–6.9 flat. These are whole-scene measurements from `artifacts/094/sun/worlds/timing.json`. The vehicle close-up was a separate visual check.

### 2026-12-18 · Exterior, walking and axial flight

#### Hull and size assumptions

The exterior uses a generated shell with end caps, docking collars, rings, service panels and ribs. Exterior looks from inertial space. The half section locks to the body and clips the whole scene at the axis. Its slider rotates the wall under the plane using the existing map seam. Returning to the interior removes the hull. Hidden interiors skip their environment and terrain updates while fixed steps continue. Geometry comes from three small recipes. These are preview parameters only. There is no editor file format, hull stress solver or global collision mesh.

| Concept | Radius | Length | rpm at 1 g | Example steel hoop load |
| --- | ---: | ---: | ---: | ---: |
| Small | 800 m | 8 km | 1.06 | 158 MPa |
| Medium | 1,600 m | 16 km | 0.75 | 220 MPa |
| Large | 3,200 m | 32 km | 0.53 | 343 MPa |
| Future | 32 km | 320 km | 0.17 | 2,561 MPa |

A thin rotating ring gives a preliminary comparison. Assume a steel density of 7,850 kg/m³, payload of 2,000 kg/m², internal pressure of 101,325 Pa, and an equivalent load-bearing thickness of radius / 800. Equilibrium gives hoop stress = density × g × radius + (pressure + payload × g) × radius / thickness. The first three examples fall below an illustrative half of a 690 MPa yield strength. [SSAB lists structural plate in this strength range](https://www.ssab.com/en/brands-and-products/strenx/product-offer/700/e-f). The thickness is an equivalent area of many members, far beyond a single plate. The large case is marginal even under these assumptions. The visual oceans and hills have no simulated mass. Filling them with rock and water would invalidate the assumed payload. Shielding, pressure bulkheads, connections, fatigue, buckling, thermal cycles, stability and assembly are open. [The NASA settlement study](https://nss.org/settlement/nasa/75SummerStudy/Chapt4.html) illustrates why shielding and rotation matter. These are gameplay studies. The last case presumes a hypothetical higher specific strength without assigning a nanotube rating.

#### Local worlds

The vehicle, walker and aircraft use the same fixed clock. Each maintains its own Ribcage contact world. A view change leaves the active actor intact. Choosing another actor frees the previous actor world. The rover continues to exist in its own world. The actors cannot collide with one another. Size changes start a new simulation. The human and plane keep their dimensions in metres while the existing rover, dock and terrain scale together.

The walker uses the station gait and the rover's sliding fine terrain grid, starting halfway around the wall from the dock. Its mesh follows the live joint frames. The plane uses the dimensions and part layout of the Ribcage runway experiment with modified gear. The 3,200 × 120 m strip is a dedicated raised surface. The aircraft flies toward local +Z, aligned to habitat +X. The cabin axis in aircraft coordinates is therefore along Z and the spin vector is (0, 0, −ω). The axis passes through (0, (radius − runway altitude) × scale, 0). The solver applies centrifugal and Coriolis acceleration in both worlds. Co-rotating still air is the aero compiler's zero wind. The scenery and clouds do not supply wind or density.

Auto flight commands engine throttle, elevators, rudder and differential brakes. In trials the long flexible wings developed severe adverse yaw with aileron feedback alone. The pilot also applies bounded opposing wingtip forces for roll and yaw and a speed-dependent downward load during rollout to represent lift dumping. These are explicit control assists without a simulated fuel supply. Takeover gives direct throttle and control inputs with pitch and heading damping. The demo pauses the plane outside the strip's test bounds. There is no free-flight collision field for the rest of the cylinder. Wing surfaces follow live node triangles. The shadow is a vertical footprint on the strip.

#### Checks on 18 December

All 22 headless habitat specifications and the engine build passed. To repeat the checks, run the installed Angular CLI with `test demo-app --include=**/cylinder-coast/habitat.spec.ts --watch=false --browsers=ChromeHeadless`, then `build triangular-engine`. The repository document check still reports five unrelated findings in plans 081, 087 and 088.

`node tools/cylinder-actors.cjs` exercises the installed Wasm in Node. Walk for eight seconds with a turn, stop for three seconds, then run the 269-node plane from rest. Local results are in `artifacts/cylinder-coast/actors-<pid>.json`. Stations below are metres from the beginning of the strip, measured at the midpoint between nose and engine. Takeoff requires half a metre of wheel clearance. Touchdown is the first return within 2 cm. Stopping requires speed under 0.25 m/s for a second, contact within 3 cm and less than four degrees of bank.

| Size | Takeoff | Touchdown | Vertical speed (m/s) | Stop | Max lateral displacement |
| --- | ---: | ---: | ---: | ---: | ---: |
| Small | 271 | 1,023 | −0.90 | 1,412 | 13.8 |
| Medium | 273 | 1,008 | −1.02 | 1,473 | 10.8 |
| Large | 272 | 999 | −1.10 | 1,355 | 13.4 |
| Future | 270 | 990 | −1.21 | 1,475 | 1.6 |

No broken beams. After touchdown, the lowest wheel point rose at most 5.1 cm and bank reached about ten degrees on some rollouts. Axial displacement during the two seconds after stopping was at most 4 mm, rounded to millimetres. In every size the walker ended the moving segment about 4.1 m forward and 1.2 m to the side and stayed upright. The walker moved at most 11 cm more during the stop.

Run `node tools/cylinder-inspect.cjs http://triangular-demo.localhost:4200 --land` in an exclusive slot for a headless browser check. It switches all sizes, moves the section, turns and stops the human, unfolds and refolds during flight, checks touchdown and switches from throttle and rudder input back to the rover. Local screenshots regenerate under `artifacts/cylinder-coast/<timestamp>/`. A headless hardware WebGPU run on NVIDIA Ampere at 1600 × 960 measured 120 intervals per pose after 22 warm frames. Sample p95 was 7.2 ms exterior, 6.7–6.9 ms section, 9.5 ms walking, 11.0 ms flying and 11.0 ms in flat flight. These are short render intervals on an intermediate build before the final differential braking and gear drawing changes. One exterior interval reached 18.9 ms. This is not a full gameplay budget or a measurement of transition hitches.

The [68-second narrated walkthrough](../../artifacts/videos/cylinder-hull/run-rfjmqr/demo.mp4) is local only. Regenerate from the workspace root with `node node_modules/@daxur-studios/stop-motion-ui/bin/stop-motion-ui.mjs run tools/scene-tests/cylinder-hull.video.mjs --out artifacts/videos/cylinder-hull --codec h264`. Set `CYLINDER_URL` to the preview host when testing an isolated checkout. The recording exercised the revised gear drawing, section rotation and a full assisted runway run while unfolding and closing. It includes labelled accelerated waits. A manually flown landing and an unrestricted circuit remain untested.

## Coast flight and gear drop

**Coast flight** starts another takeoff. At 400 m along the runway the assist commands a left bank and a 42° heading change, then levels out. **Take control** retains pitch damping, heading hold and wingtip jets. In the chase view the pilot looks along local +Z with +Y up, so D and E turn toward −X. The runway approach retains its original differential braking and lift dump. The three exercises each start a fresh aircraft.

The previous strip-only contact world stopped at its edges. A moving 49 × 49 grid at 2 m spacing now samples the graded fine coast triangles in aircraft axes, with the original 3.2 km × 120 m platform overriding the ground under the runway. Updates occur at 22 m offsets. The wheel readout follows the solver grid's diagonal. At 6° from the current tangent, a rigid change of coordinates rotates the intact craft and its velocities around the habitat axis in 7.5° increments. The runway remains in its construction frame. The cut only changes draw offsets. Ribcage still supplies the spin field once per step.

The coast grid approximates sharp edges over a cell and treats water as solid. There is no separate underside or wall contact, endcap solver, collision with trees or buildings, or continuous simulation of debris far from the fuselage. The test pauses within 16 m of an end or 30 m of the spin axis. The assisted departure holds an altitude relative to the runway and does not avoid mountains. A full circuit, a manual return and a flown crash into rough ground remain open.

**Gear drop** starts with the engine off and a nominal 24 m drop over the default road at axial and circumferential zero. This is an isolated vertical impact experiment. On the first break the motor cuts and the tangent frame stays fixed. After 150 more physics steps the aircraft pauses for inspection. The count is from beam break events checked against the final solver flags. The display still simplifies gear and skin geometry.

### Departure checks

Run `node tools/cylinder-actors.cjs` for the original walks and landings and `node tools/cylinder-actors.cjs --coast` for the new exercises. The latter writes local replay references to `artifacts/cylinder-coast/coast-<pid>-<scale>.json`. The new suite follows each departure with five seconds of right turn at 15% throttle. All four turns passed. Normal landings stopped with zero breaks and at most 5.1 cm rebound. The 25 cylinder specifications passed.

| Habitat | Departure time before takeover | Changes of basis | Clearance at takeover | Drop sink speed | Beams broken in drop |
| --- | ---: | ---: | ---: | ---: | ---: |
| Small | 45 s | 7 | 207 m | 17.52 m/s | 7 |
| Medium | 45 s | 3 | 371 m | 17.85 m/s | 15 |
| Large | 126.7 s | 8 | 702 m | 17.93 m/s | 6 |
| Future | 45 s | 0 | 4,984 m | 15.73 m/s | 1 |

Large reached axial station 3,487 m from the near threshold, 287 m beyond the far threshold. No takeoff or departure broke a beam. On steps changing basis the maximum radial displacement was 2.9 cm across the runs, including actual flight motion. The first cross-runtime replay disagreed by step 60. Initial geometry and position arrays were identical, but host trigonometry differed in the final decimal places. Rounding control outputs to six decimals before issuing commands kept solver precision intact.

For the browser check run `node tools/cylinder-inspect.cjs http://triangular-demo.localhost:4200 --departure artifacts/cylinder-coast/coast-<pid>-1.json` in an exclusive slot. Use the matching Large reference from the same build. Local screenshots regenerate under `artifacts/cylinder-coast/<timestamp>/`.

In Large, all 37 one-second departure samples, four one-second drop samples and the paused impact state matched between Node, a fixed-view Chrome control and Chrome with projection and cut changes. The browser exercised manual takeover and a right turn. One isolated WebGPU run on NVIDIA Ampere at 1600 × 960 sampled 120 render intervals per pose after 22 warm frames. The 95th percentile was 19.4 ms banking, 14.3 ms at the cut, 17.1 ms over the coast, 16.2 ms in the manual turn and 7.4–7.5 ms with the aircraft paused. Worst sampled interval was 26.3 ms. Machine load was not capped. An earlier run reached 30.8 ms at the 95th percentile in the bank. A steady 60 fps with gameplay headroom remains unproven.

The [56-second narrated departure and impact](../../artifacts/videos/cylinder-flight/run-1nDbMB/demo.mp4) is local only. Regenerate with `node node_modules/@daxur-studios/stop-motion-ui/bin/stop-motion-ui.mjs run tools/scene-tests/cylinder-flight.video.mjs --out artifacts/videos/cylinder-flight --codec h264`. Set `CYLINDER_URL` to target an isolated preview. The takeoff wait is labelled at 4×.

### Manual turns

Taking control during the takeoff run could leave the engine at 100% indefinitely. In Large, after three seconds of right turn and six seconds hands off, the trainer had swung from 21.09° right bank to 30.01° left. Heading error peaked at 9.54° in the final two seconds. We measured the deformable solver nodes before camera projection. Damping alone reduced the initial swing but still let the plane accelerate into another oscillation.

Manual flight now measures the orientation of the line between the two tip jets at 60 Hz, with wraparound and the cylinder's local vertical accounted for. The jets damp changes in that orientation. Ailerons steer toward 15° of bank and help roll level after release. The 10 Hz rudder loop reacts less to rapid nose motion. The wing structure, rotating frame, automatic approaches and camera are unchanged. A soft governor reduces engine thrust near 40 m/s without increasing low power requests. The slider retains the requested setting. A dive can still exceed this speed.

Run `node tools/cylinder-actors.cjs --handling` to take over at 13 s with full power selected, hold D at 17–20 s, release until 26 s, then turn left and pull up. The test samples every physics step. Settled errors cover 24–26 s and 37–41 s. All four sizes climbed above 4.5 m/s during the pitch command and response, with no damage or touchdown. All 26 cylinder specifications passed. The 15% throttle takeover check in `--coast` passed at all sizes. Every sampled departure and drop hash before manual input matched the previous build.

| Habitat | Peak speed (m/s) | Opposite bank after D | Max settled bank | Max settled heading error |
| --- | ---: | ---: | ---: | ---: |
| Small | 40.27 | 0.27° | 0.69° | 0.071° |
| Medium | 40.18 | 0.45° | 0.48° | 0.063° |
| Large | 40.16 | 0.49° | 0.49° | 0.049° |
| Future | 40.13 | 0.41° | 0.41° | 0.021° |

The [27-second keyboard flight](../../artifacts/videos/cylinder-handling/run-gTznKI/demo.mp4) is local only. Regenerate with `node node_modules/@daxur-studios/stop-motion-ui/bin/stop-motion-ui.mjs run tools/scene-tests/cylinder-handling.video.mjs --out artifacts/videos/cylinder-handling --codec h264`. It takes over before lift-off and checks bank and heading six seconds after each key release in Chrome.

### Assisted aircraft lap

The Fly lap exercise uses a second runway along the cylinder's circumference. Ribcage rotates the live flexible aircraft between overlapping tangent frames and supplies the spin field. The instructor adds a bounded, mass-proportional lift correction and a grounded brake correction to counter acceleration along the flat runway. The aircraft remains in the physical contact world while the map unfolds or its cut moves.

The Large fixture completed the lap in 26,252 fixed steps. It touched down at 253.2 m along the runway, with a local descent rate of 1.61 m/s, and stopped at 330.5 m. No beams broke. The stop was 0.58 m off the centreline. This is an assisted flight test. Unassisted flight and other cylinder sizes have not been verified for the lap.

An isolated WebGPU run at 1920 × 1080 on an RTX 3080 Laptop GPU sampled 120 normal-speed frames near each of 60°, 180° and 300°. With all layers on, the seam moving and the projection sweeping from 0 to 1, the combined median frame interval was 16.9 ms and p95 was 26.1 ms. The worst interval was 137.7 ms. The three window p95 values were 21.9, 23.8 and 29.5 ms. This run does not establish a steady 60 fps or gameplay headroom.

The rest of the lap used extra fixed steps per rendered frame to shorten the test. Those frames had a 133.1 ms median and 151.0 ms p95 and are reported separately. The combined GPU timer verdict was inconclusive because the accelerated frames reduced sampling cadence. The live landing matched the headless result and had no broken beams. Machine load was not capped. The local trace is `artifacts/cylinder-coast/1797626809088/plane-lap.json`.

Run `node tools/cylinder-plane-lap.cjs` through the machine's test queue. The local result is `artifacts/cylinder-coast/plane-lap-node.json`. For live rendering and moving-seam timing, set `CYLINDER_URL` to the served checkout and `CYLINDER_PLANE_LAP=1`, then run `node tools/cylinder-check.cjs` in an exclusive slot. Normal-speed windows and accelerated simulation frames are reported separately.

### Cylindrical wind and runway return

2026-12-20. The demo pins the local 0.29.0 Ribcage package snapshot `ca16c955`, including matching optional Wasm exports. The earlier uniform wind preview is superseded. A fixed weather command and one thermal feed the moving frame. Each element sees local wind. The probe drives the instruments and airspeed controller. The long runway uses positive Z as the axis. On the lap the axis is positive X and the patch bearing reverses sign. The projection and seam stay in rendering.

- **Soar, Large.** The powered trainer cut thrust before the 360 m measured pass. With a 7 m/s column it climbed from 33.96 to 45.28 m above the reference circle. With the column removed it descended from 35.73 to 8.35 m. Both passes had zero thrust throughout that interval and no broken beams. The wingtip attitude assist remains enabled. No lap lift correction runs in Soar. The markers use the column's actual radius and height range.
- **Fly lap, Large.** The first approach stalled. A stop alone allowed a sideways landing. The instructor now eases into the glide slope and reduces pitch at low airspeed. Both checks require forward speed, limited sink, bank, pitch and heading error. The assisted WebGPU run crossed 44 patch changes and measured air from −1.25 to +4.98 m/s along local up. It touched down at 38.18 m/s forward, 1.75 m/s down, 2.19° pitch, −1.50° yaw and 0.02° bank. It stopped 343.48 m along the strip, 9.06 m off centre with no breaks. This exercise uses power, radial lift and brake assistance.
- **Rendering.** All environment layers on, projection 0 to 1 and cut 0 to 358.17°. On an RTX 3080 Laptop GPU at 1920 × 1080 DPR 1 the three normal-speed windows (360 frames) gave 8.9 ms median and 15.2 ms p95. Nine intervals exceeded 16.67 ms, worst 91.7 ms. The other 1,369 accelerated frames gave 81.3 ms median and 102 ms p95. Combined timing inconclusive due to uneven cadence. No sustained frame budget claimed.
- **Reproduction.** With the local snapshot installed, run `node tools/cylinder-plane-lap.cjs` for the paired glides and headless lap. Set `CYLINDER_URL` to the served checkout and optionally `CYLINDER_BROWSER_PATH` to the installed Chrome executable. Run `node tools/cylinder-check.cjs --plane-lap` in an exclusive slot for the browser trace (local only, `artifacts/cylinder-coast/1797784398300/plane-lap.json`). Use Stop Motion UI with `tools/scene-tests/cylinder-soaring.video.mjs` for the narrated glide. Habitat specs and library build passed. Manual control, sustained circling and full flights at other scales remain open.

### Lake and river

2026-12-20. Local Ribcage 0.29.0 archive b5a312bb supplies cylindrical pressure, current, immersion and the 30 Hz virtual pipe rule. [Boat](../../projects/demo-app/src/app/pages/cylinder-coast/boat.ts) is a sealed 4.8 × 2.2 m rigid hull with four wetted stations, no engine and no position correction. The 60 Hz frame spins about X. East points toward negative Z at launch. A 12 cm maintained head per metre drives a uniform 2 m deep reach with equal supply and outflow. The physical surface stays at sea level. Cut flow removes the head, retaining fluid and hull momentum. The striped posts show the middle 18 m of a 24 m current. Launching on the lake or river replaces the boat. At 68 m the river trial pauses. No connection between the two sites, flood routing, grounding, bank collision, wake feedback or waves. Use the default dock, as moving the graded road across a launch can cover it.

- Run `node tools/cylinder-boat.cjs`. At all four sizes the lake and river with supply off moved less than 1.3 cm along the channel in 60 seconds. Starting 12 cm above equilibrium had introduced 73 cm of drift on Small through the initial heave. Launch 2 mm above equilibrium. Under flow the boat reached 68 m in 2258–2265 steps at 2.36–2.39 m/s in a 2.616 m/s stream.
- Run `node tools/cylinder-check.cjs --boat`. Large, 1920 × 1080, WebGPU RTX 3080 Laptop, layers on. At 4,299 frame samples the live boat matched a second boat at the same tick, final hash 5ec21c371ba10b67. The second mesh was visible on 45 frames. Maximum sampled draft error 3.7 mm. Animation frame intervals with the comparison running measured 7.6 ms median and 10.7 ms p95. This single run is not a GPU budget.
- The [narrated walkthrough](../../tools/scene-tests/cylinder-boat.video.mjs) and timing preceded a final adjustment to mixed wet/dry edges. Use the local Stop Motion UI CLI with `run tools/scene-tests/cylinder-boat.video.mjs --out artifacts/videos/cylinder-boat`. The fine boat view divides the original curved edges into eight. Preserve terrain diagonals and fan out from the opposite corner at resolution transitions. All 28 habitat specs passed in headless Chrome, including triangle winding, patch area and launch curvature error. Engine build passed. No repeat timing after the edge fix.

### Powered river to lake navigation

2026-12-20. The 68 m pause is retired. [Waterway](../../projects/demo-app/src/app/pages/cylinder-coast/waterway.ts) uses the existing signed coast grid. Solve a steady pressure field once with a maintained inlet, zero head on open lake edges, no flux through dry neighbours and conductance proportional to the shallower depth. This is an imposed supply equivalent to 165 reference metres of pressure head. The visible water stays at sea level. Ribcage advances each active velocity at 30 Hz, then applies the hull-centre sample as local current, pressure and drag in the 60 Hz spinning frame. The local uniform sample suits one small hull. No dynamic water levels, flooding, wakes or other river networks.

Differential stern forces drive and turn the boat. Forward power tapers below 1.5 m clearance to keep the screws wet enough to back off the bank. The contact patch uses 33 × 33 heights at one metre spacing and rotates with the boat's local frame. Split mixed triangles at sea level for the fine boating view along this route. Keep the default dock. Relocated earthworks, shoals elsewhere and collision with structures are outside this test.

- `node tools/cylinder-boat.cjs` passed neutral lake, supply off and drift at four sizes, a waypoint drive from River to Lake on Small using thrust and steering through two changes of basis, and bank impact, stop and reverse with Ribcage contact reports. The habitat specs in headless Chrome and engine build passed.
- `node tools/cylinder-check.cjs --boat` passed on Small with all environment layers, 1920 × 1080 WebGPU, RTX 3080 Laptop. From Mouth to Lake, 135.09 m, 3,269 frame samples matched a parallel reference world, including 69 frames with the split mesh visible. Draft error below 1.5 mm. Median frame interval 6.3 ms, p95 8.4 ms, one run including the comparator. The right vector's absolute dot with the displayed normal stayed below 2e-14 throughout the seam and morph sweeps. Screen up remained positive. The browser also drove onto a bank and reversed into deeper water. See [camera guidance](../../projects/triangular-engine/demo-kit/README.md#following-curved-ground).
- Local narrated evidence can be regenerated with the Stop Motion UI CLI using `run tools/scene-tests/cylinder-boat.video.mjs --out artifacts/videos/cylinder-navigation --codec h264`. The film starts the drive at Mouth to show the short crossing and relaunches there for grounding.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
