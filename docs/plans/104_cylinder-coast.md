---
type: Plan
title: "Cylindrical coastline and planning view"
description: "Unroll an inhabited shore for planning while Ribcage continues in the spinning world."
timestamp: 2026-12-15T00:00:00Z
tags: [engineering-records]
record: /docs/engineering-records/104_cylinder-coast.md
map_schema: 1
document_id: plan-104
initiative_id: "cylinder-coast"
performance:
  - id: cylinder-coast-v1
    url: http://triangular-demo.localhost:4200/cylinder-coast?testSuite=cylinder-coast&testVersion=1&testProfile=headless-hardware&testRepetitions=1&testAutoStart=1
    status: functional-pass-timing-inconclusive
  - id: cylinder-coast-v2
    url: http://triangular-demo.localhost:4200/cylinder-coast?testSuite=cylinder-coast&testVersion=2&testProfile=headless-hardware&testRepetitions=1&testAutoStart=1
    status: functional-pass-timing-inconclusive
---

# Plan 104: Cylindrical coastline and planning view

Open the [coastline](http://triangular-demo.localhost:4200/cylinder-coast). Select **Flat map**, click a site, then select **Cylinder**. Drag the slider to stop anywhere between them. **Bay** brings the shore closer. **Fly across** starts a closed-cylinder round trip through the axis. See [ER 104](/docs/engineering-records/104_cylinder-coast.md) for measurements and limits.

Choose **Dock** for a close view of Dock 01. Grab the deck and drag it. The orange trim turns turquoise on selection. Choose **Overview** and **Flat map** to see both halves together. Drag either half, then use **Dock** and **Cylinder** to inspect the join. **Reset dock** returns it to the middle of the cut. Changing size or switching vehicles starts a new simulation.

Choose **Drive lap** to drop onto the apron, line up with the centre stripe and drive down the ramp. **20× lap** speeds up the trip and still runs every physics step. Press **Flat map** and drag **Seam** through the rover. **Center dock** clears the working area and **Cut at dock** brings the join back. The angle in the rover panel tracks travel around the wall independently of cylinder spin. The rover brakes on its return.

Steer with **A/D** or the steering slider to take over at normal speed. **W/S** drive while held. The forward and reverse buttons stay on until you brake or change direction. **Land again** resets to a manual drop facing diagonally across the deck. Aim for the centre stripe at either end to use the ramps. Other edges are drops. Drag to orbit the vehicle. **Use rails** returns to the guided shuttle experiment.

Open the [grove](http://triangular-demo.localhost:4200/cylinder-coast?grove). Toggle **Trees · Auto LOD** for a close look at the paint used across the habitat. Choose **Look up**, then **Flat map** to see the opposite coast turn away. **Grove** returns to the same beach in the current projection. In **Overview**, slide the seam through a cloud and switch off **Clouds** to see the ground underneath. **Planet layers** returns to the original surface for comparison.

Open the [exterior](http://triangular-demo.localhost:4200/cylinder-coast?hull). Drag to orbit and scroll to zoom. Change the hull design, then choose **Cutaway** and drag **Section** to see another half. **Interior** returns to planning. Changing size restarts physics. The three steel concepts and one speculative size use Earth gravity at sea level. See [the assumptions](../engineering-records/104_cylinder-coast.md#hull-and-size-assumptions).

**Walk** starts on the coast opposite the dock. Use W to start, S to stop and A/D to turn. **Fly plane** runs a short assisted takeoff, climb, descent and braked rollout. Choose **Coast flight** to take off, bank left and leave the strip. Use **Take control** or move the throttle for assisted manual flight. W/S pitch down/up, A/D bank and turn, Q/E steer the rudder, and space applies the brakes. Release A/D to roll level. Manual flight eases back the engine near 40 m/s. The slider keeps your power request and the upper left readout shows the reduced engine setting while speed assist is active. **Gear drop** starts a separate 24 m engine-off test over the road. **Runway landing** returns to the original approach. **Restart** repeats the selected exercise. **Follow** resumes the camera, and **Center here** moves the cut away from the subject.

<!-- tri:scope -->

Choose **Boat**, then launch at **River**, **Mouth** or **Lake**. These start a new hull on the same continuous waterway. Hold W for ahead, S for reverse and A/D to turn. Release to drift. On Small, drive straight from Mouth for a short crossing into the lake. **Cut flow** and **Start flow** control the supply. **Flat map**, **Seam**, **Cut here** and **Center here** change the view. See [navigation checks and limitations](../engineering-records/104_cylinder-coast.md#powered-river-to-lake-navigation).

## Intended outcome

Keep the physical habitat rotating while its interior opens to a rectangle. A planning mark, instanced buildings, still water and a moving test body must agree on which way is up. Exercise a 3.2 km radius by 32 km long habitat and a geometrically similar 10× version. Keep this fixture in its own demo. Leave shared terrain, editor, physics and atmosphere work untouched.

## Phases and acceptance

- **shore** — Join the coast across the cut, vary detail by projected footprint and fly across the axis. Acceptance: No open internal edges, no rejected in-view sample in the test poses, and identical coastline triangles at both levels. Compare with all coarse patches drawn.
- **map** — Continuously unroll to a rectangular planning surface. Acceptance: The pin retains its body address, height is preserved, and visible instance origins stay within 0.01 pixel of an independent arc calculation. Paired Ribcage throws must produce identical hashes at matched steps with and without projection changes.
- **cost** — Compare closed, half open, flat, a full sweep and the crossing. Acceptance: Save three warm runs per case and size on a hardware adapter with frame intervals, CPU updates, GPU timer validity, patch counts and worst hitch. Record a separate narrated demonstration. Keep combined lighting, atmosphere, water simulation, contact and editing budgets open.
- **dock** — Select and move one building on the closed wall, during unfolding and from either cut edge. Acceptance: Preserve its unique connected Ribcage vessel through edits, spinning, probe relaunches and projection changes. Check all physical corners and compare a closed replay with a morphing one at both scales.
- **rail** — Land a driven Ribcage shuttle on two rail beams attached to the dock and move the map cut. Acceptance: Observe four solver pairs after touchdown through a crossing in each direction, an unfold and a return. Preserve the vehicle and building identities, compare state hashes with an unchanged view at both sizes, check a drag with an offset cut, and measure driving and seam motion separately.
- **rover** — Drive a sprung, steerable Ribcage rover freely across the dock. Acceptance: Check the full roof and its edges, drive across the moving cut at oblique angles during projection changes, measure all four tyre clearances, compare both world hashes with a fixed view at both sizes and record driving and moving-cut frame costs.
- **lap** — Leave the roof and drive around the curved terrain in the shared moving frame. Acceptance: Return to the same dock with one live vehicle after a full turn at both scales. Compare the moving view against a fixed replay, check tyre clearance and continuity across changes of basis, take over manually, and measure driving during morph and seam changes.
- **environment** — Use the cell-planet materials inside the wall. Acceptance: Inspect the same shoreline, lit cloud volumes and trees through the bend and moving cut. Near models must give way to surface paint from the same placements on the opposite wall. Compare frame cost with the bare coast while the rover runs.
- **clouds** — Vary the cloud banks and reduce work in empty space. Acceptance: Compare identical weather and camera paths with the original box march. Record a complete assisted lap with all layers active while continually changing projection and seam. Track tyre clearance and separate normal and accelerated rates.
- **inspection** — Inspect a closed, configurable hull and a lengthwise section. Acceptance: Orbit both, switch between four physical radii and resume interior play without changing the simulation on a view change. Record the material assumptions.
- **inhabitants** — Walk on the coast and fly a flexible gear plane in the moving frame. Acceptance: Show a controlled walk, lift-off and touchdown on a marked axial strip, with the visual cut independent of physics. Measure the new modes.
- **departure** — Fly past the runway on the curved coast. Acceptance: Keep the plane intact through a change of basis, take over and turn, compare sampled states during seam and projection changes, and demonstrate structural damage in a separate gear-first impact. Recheck normal landings at all sizes.

- **soaring** — Launch under power, then glide through a wall-fixed thermal. Show rising and sinking air in both projections. A pilot can take over and use the same wind field.

The Large fixture now uses Ribcage spatial wind for **Soar** and **Fly lap**. See the [glide comparison and assisted landing](../engineering-records/104_cylinder-coast.md#cylindrical-wind-and-runway-return) for results. Manual flight review and sustained circling remain open.

## Relationships

- Related to [surface detail](059_lod_surface_core.md). This is an independent fixture with no new public engine API.
<!-- /tri:scope -->

## Current phase status

| Phase    | State   |
| -------- | ------- |
| shore | in_progress |
| map | done |
| cost | done |
| dock | done |
| rail | done |
| rover | done |
| lap | done |
| environment | done |
| clouds | done |
| inspection | done |
| inhabitants | done |
| departure | done |
| soaring | in_progress |

<!-- tri:review version="1" scope-hash="f8ebf0d96c2713a282f92dbb438f8e44628778d26c374eea850fe8669cd0b53f" reviewed="2026-12-18" reviewer="agent" -->
<!-- /tri:review -->

## Delivery progress

2026-12-20 — The unpowered boat floats and drifts at four sizes. [ER 104](../engineering-records/104_cylinder-coast.md#lake-and-river) records the wall-relative flow, paired projection check and bounds.

2026-12-18 — Manual steering now damps wing sweep and levels after release. [ER 104](../engineering-records/104_cylinder-coast.md#manual-turns) records the full-power reproduction and four-size check.

2026-12-18 — Assisted coast departure, manual turn and a separate gear-first drop passed at four sizes. [ER 104](../engineering-records/104_cylinder-coast.md#departure-checks) records the replay comparison, terrain contact limits and performance.

2026-12-18 — The three exterior designs, section view, walking and assisted runway flight are ready for visual review. All four physical sizes passed the scripted walk and flight. [ER 104](../engineering-records/104_cylinder-coast.md#checks-on-18-december) records the assistance, bounds and measurements.

2026-12-16 — Rover checkpoints at 180° matched byte for byte in Node and Chrome at 1× and 10×. Both runtimes restored the Node save and matched every remaining physics step through docking. [ER 104](../engineering-records/104_cylinder-coast.md) records the checkpoint data, hashes and scope.

2026-12-16 — Four cloud shapes share one shadow lookup. Both assisted laps returned to the dock with all layers enabled through repeated projection and seam sweeps. See [ER 104](../engineering-records/104_cylinder-coast.md) for the control, timing variability and the 73 ms hitch during braking.

2026-12-15 — Node and Chrome matched both physics world hashes on every step of the assisted circuit at 1× and 10×. [ER 104](../engineering-records/104_cylinder-coast.md) records the steering and contact changes, 197,525 matched steps and replay limits.

2026-12-15 — The inside wall shares the planet material, water shading, daylight model, cloud volume bake and tree shapes. [ER 104](../engineering-records/104_cylinder-coast.md) records the controls, visual checks and noisy paired frame costs. The habitat uses static cloud banks and a steady internal light.

2026-12-15 — The rover drove from Dock 01 around the graded coast and braked back on the apron at both sizes. [ER 104](../engineering-records/104_cylinder-coast.md) records the live control check, projection comparisons, provisional timing and terrain limits.

2026-12-15 — The rover and shuttle use the shared moving frame from the pinned local Ribcage 0.20.0 build. [ER 104](../engineering-records/104_cylinder-coast.md) records the steering correction and per-step agreement between Node and Chrome on the deck.

2026-12-15 — The default rover drives over the full deck, with independent steering, a movable cut and projection controls. [ER 104](../engineering-records/104_cylinder-coast.md) records the wheel measurements, paired replays, frame costs and the boundary of the local deck simulation.

2026-12-15 — A rail shuttle lands and drives across the adjustable cut. [ER 104](../engineering-records/104_cylinder-coast.md) records the rotating-frame assumptions and contact evidence. Steering away from the rails needs a separate deck collision model.

2026-12-15 — Dock 01 stays one attached Ribcage frame during editing and projection changes. Browser input, replay and cost results are in [ER 104](../engineering-records/104_cylinder-coast.md). Collision response and free motion remain separate work.

2026-12-15 — The map and first cost comparison are complete. See the [numbers and video location](../engineering-records/104_cylinder-coast.md). Shore review remains open for a full frame-by-frame comparison with the uncropped control. Visual acceptance and representative game load remain open.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.
