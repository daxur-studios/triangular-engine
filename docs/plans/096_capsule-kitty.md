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
- **jump** — Add an in-place jump with a crouch, lift, landing and delayed belly wobble. Acceptance: check planted paws, the airborne arc, landing recovery, smooth skin and helmet clearance, then inspect the slim, heavy and equipped cats in the viewer.

- **rest** — Give the cat standing and seated idle loops. Acceptance: check breathing, blinks, ear flicks, gaze, planted paws and the folded rear silhouette at both girth extremes and with the kit.

- **transition** — Animate the move between Idle and Sit in both directions. Acceptance: inspect the paw tuck, settling motion, continuous skin, fitted space kit and playback behaviour including reversal and pause.

- **loaf** — Add a sleepy loaf to the resting poses. Acceptance: inspect the tucked feet, curved tail, closing eyes and slow breathing at different girths, with and without equipment. Verify playback and reversal.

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
| jump | done |
| rest | done |
| transition | done |
| loaf | done |

<!-- tri:review version="1" scope-hash="e0ecf78238f621ce65917fcf8ba834f1af96dec04d822e3b3461773af0ea6676" reviewed="2026-12-13" reviewer="agent" -->
<!-- /tri:review -->

## Delivery progress

- [x] 2026-12-12 — Built and checked the [standalone study](/projects/brep-poc/studies/capsule-kitty/README.md). Visual acceptance remains open before animation or integration.
- [x] 2026-12-12 — Replaced the two-piece shape with a single rising loft. Checked the bare silhouette and refitted the space kit.
- [x] 2026-12-12 — Joined the legs to the sampled loft. Verified the mesh across all 28 combinations of pose, equipment and girth and inspected the leg transitions from below.

- [x] 2026-12-12 — Added a walk cycle, belly wobble, tail follow-through and independent pupil jiggle. Checked paw contact, helmet clearance, the slim and chunky silhouettes and motion controls.
- [x] 2026-12-12 — Added the bounding run. Checked staggered paw contact, suspension, boot clearance and the bare and equipped silhouettes.
- [x] 2026-12-12 — Added a jump. Checked the flight arc, paw contacts, belly rebound, eye motion and space kit fit. Inspected the slim, heavy and equipped cats through the cycle.

- [x] 2026-12-12 — Added Idle and Sit. Checked blinks, glances, independent ear flicks, breathing, seat and paw contact, the folded leg blend and the fit of the helmet.

- [x] 2026-12-12 — Connected Idle and Sit with a reversible move. Checked planted support, intermediate folds, the return to standing, fitted gear, timeline controls and reversing during playback.

- [x] 2026-12-13 — Added Loaf and checked the tuck, sleepy eyelids, breathing, return to standing, boot clearance and playback in both directions.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.
