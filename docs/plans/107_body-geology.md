---
type: Plan
title: "Body-specific planetary geology"
description: "Implementation goals and acceptance criteria."
timestamp: 2026-12-24T00:00:00Z
tags: [engineering-records]
record: /docs/engineering-records/107_body-geology.md
map_schema: 1
document_id: plan-107
initiative_id: "body-geology"
performance: []
---

# Plan 107: Body-specific planetary geology

Status: **in progress**. Evidence and decisions: [ER 107](/docs/engineering-records/107_body-geology.md).

<!-- tri:scope -->

## Intended outcome

Each body gets seeded ground shaped by its own history, starting with the Moon. Features have real proportions, cross map
cells freely and look right from orbit to standing height. The cell graph summarises the ground but no longer shapes it.

Constraints:

- The same settings give the same surface in any query order and through any map graph.
- Heights are metres and depend only on direction, so meshes, collision and placement can share one function.
- Time, memory and appearance are measured against the previous Moon with every change.
- The previous Moon stays the default until the owner approves the change.

Out of scope: streaming, detail levels, surface materials, overhangs and tunnels, and physics. They belong to the terrain plan.

## Phases and acceptance

- **moon** — Generate basins, craters, lava plains, ridges, channels, faults, domes and rays. Acceptance: tests pass for repeatability, continuity across cells, poles and index borders, fresh crater shape, and lava cover for several seeds. Before and after pictures use the same cameras from orbit to 2 m.
- **terrain** — Draw this ground in the current planet renderer. Acceptance: the height bake accepts the geology settings, drawn and collided heights agree, and frame cost is measured on hardware.
- **bodies** — Add bodies with different histories. Acceptance: each body has its own profile and comparison pictures, and shares the event and sampling code where it fits.

<!-- /tri:scope -->

## Current phase status

| Phase   | State       |
| ------- | ----------- |
| moon    | in_progress |
| terrain | planned     |
| bodies  | planned     |

<!-- tri:review version="1" scope-hash="ef1581374939d9cb8800d37bb5174f7995b652da3006cd9a072ae7769b9cdfc1" reviewed="2026-12-24" reviewer="agent" -->
<!-- tri:item id="Q1" kind="intent" applies-to="terrain" blocks="terrain" state="open" -->

- [ ] Should the geology Moon replace the previous Moon as the default?
  - Why it matters: every height on the body changes, so bases, landing sites and saved positions move.
  - Next action: the owner decides after reviewing the before and after film.
    <!-- /tri:item -->
    <!-- /tri:review -->

## Delivery progress

Record dated milestones, evidence and material changes in the linked Engineering Record.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.
