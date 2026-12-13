---
type: Plan
title: "Parametric capsule kitty study"
description: "An adjustable toy cat for visual review."
timestamp: 2026-12-12T00:00:00Z
tags: [engineering-records]
record: /docs/engineering-records/096_capsule-kitty.md
map_schema: 1
document_id: plan-096
initiative_id: "capsule-kitty"
performance: []
---

# Plan 096: Parametric capsule kitty study

Status: **done**. Evidence and decisions: [ER 096](/docs/engineering-records/096_capsule-kitty.md).

<!-- tri:scope -->

## Intended outcome

Build a fresh standalone study from the supplied cat art. Judge the continuous silhouette and walk on the uncovered peach cat. Use the running tuxedo cat in the third reference for the equipped variation. Preserve the existing actor. Leave production integration for a later visual decision.

## Phases and acceptance

- **study** — Render the bare and equipped cat from verified CAD parts with adjustable size, girth and colours. Acceptance: validate the solids and inspect multiple poses, views and builds in a working local preview.
- **silhouette** — Follow the full concept sheet. Make the face and body one continuous BRep loft. Acceptance: check the bare peach profile, both girth extremes and space kit fit.
- **legs** — Blend all four legs into the belly in the rendered study. Acceptance: check that one closed skin connects the capsule and legs, then inspect the profile, underside, running pose and both girth extremes.
- **walk** — Animate the continuous skin with a weight-sensitive walk and independently bouncing pupils. Acceptance: check contact and continuity through a stride, inspect the slim and heavy builds and exercise the playback and jiggle controls.
- **run** — Add a bounding run with staggered landings, an airborne stretch and weight-sensitive rebound. Acceptance: check the loop, planted paws, leg blends and gear clearance, then inspect the bare and equipped run in the viewer.

## Relationships

- builds-on: [BRep proof of concept](/docs/plans/089_brepjs_poc.md)
<!-- /tri:scope -->

## Current phase status

| Phase    | State   |
| -------- | ------- |
| study | done |
| silhouette | done |
| legs | done |
| walk | done |
| run | done |

<!-- tri:review version="1" scope-hash="e03647533178324c808b18d61d38cfc2ecd2155f4ec54ef69553e8fa3bdba63c" reviewed="2026-12-12" reviewer="agent" -->
<!-- /tri:review -->

## Delivery progress

- [x] 2026-12-12 — Built and checked the [standalone study](/projects/brep-poc/studies/capsule-kitty/README.md). Visual acceptance remains open before animation or integration.
- [x] 2026-12-12 — Replaced the two-piece shape with a single rising loft. Checked the bare silhouette and refitted the space kit.
- [x] 2026-12-12 — Joined the legs to the sampled loft. Verified the mesh across all 28 combinations of pose, equipment and girth and inspected the leg transitions from below.

- [x] 2026-12-12 — Added a walk cycle, belly wobble, tail follow-through and independent pupil jiggle. Checked paw contact, helmet clearance, the slim and chunky silhouettes and motion controls.
- [x] 2026-12-12 — Added the bounding run. Checked staggered paw contact, suspension, boot clearance and the bare and equipped silhouettes.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.
