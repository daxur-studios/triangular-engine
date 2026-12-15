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

Choose **Dock** for a close view of Dock 01. Grab the orange roof and drag it. A selected roof turns turquoise. Choose **Overview** and **Flat map** to see both halves together. Drag either half, then use **Dock** and **Cylinder** to inspect the join. **Reset dock** returns it to the middle of the cut. Changing size creates a new simulation.

<!-- tri:scope -->

## Intended outcome

Keep the physical habitat rotating while its interior opens to a rectangle. A planning mark, instanced buildings, still water and a moving test body must agree on which way is up. Exercise a 3.2 km radius by 32 km long habitat and a geometrically similar 10× version. Keep this fixture in its own demo. Leave shared terrain, editor, physics and atmosphere work untouched.

## Phases and acceptance

- **shore** — Join the coast across the cut, vary detail by projected footprint and fly across the axis. Acceptance: No open internal edges, no rejected in-view sample in the test poses, and identical coastline triangles at both levels. Compare with all coarse patches drawn.
- **map** — Continuously unroll to a rectangular planning surface. Acceptance: The pin retains its body address, height is preserved, and visible instance origins stay within 0.01 pixel of an independent arc calculation. Paired Ribcage throws must produce identical hashes at matched steps with and without projection changes.
- **cost** — Compare closed, half open, flat, a full sweep and the crossing. Acceptance: Save three warm runs per case and size on a hardware adapter with frame intervals, CPU updates, GPU timer validity, patch counts and worst hitch. Record a separate narrated demonstration. Keep combined lighting, atmosphere, water simulation, contact and editing budgets open.
- **dock** — Select and move one building on the closed wall, during unfolding and from either cut edge. Acceptance: Preserve its unique connected Ribcage vessel through edits, spinning, probe relaunches and projection changes. Check all physical corners and compare a closed replay with a morphing one at both scales.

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

<!-- tri:review version="1" scope-hash="6f26524775e9db410ad6d5c1533223cf6e5d5ee040337bf7ac017acbe2e9b453" reviewed="2026-12-15" reviewer="agent" -->
<!-- /tri:review -->

## Delivery progress

2026-12-15 — Dock 01 stays one attached Ribcage frame during editing and projection changes. Browser input, replay and cost results are in [ER 104](../engineering-records/104_cylinder-coast.md). Collision response and free motion remain separate work.

2026-12-15 — The map and first cost comparison are complete. See the [numbers and video location](../engineering-records/104_cylinder-coast.md). Shore review remains open for a full frame-by-frame comparison with the uncropped control. Visual acceptance and representative game load remain open.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.
