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

- **stretch** — Wake from a full loaf with a long reach, high hips and a soft recovery. Acceptance: check body continuity, paw contact and equipment fit at both girth extremes, inspect playback, replay and mid-stretch reversal.

- **yawn** — Give the wake-up stretch a sleepy yawn and a little pink tongue. Acceptance: check the expression, timing, close-up framing and return to the original face with both muzzle styles and the helmet.

- **reactions** — Create fresh Excited, Awe, Angry, Happy and Goofy expressions with their own cat sounds. Acceptance: inspect the five faces with both muzzle styles and the helmet, check playback, mute, replay and returning to neutral, and verify the offline sounds.

- **attitude** — Add Scared, Suspicious and Smug. Acceptance: inspect the three gestures, asymmetric eyelids, mouth shapes and calls, including the equipped cat, and check replay, mute and neutral.

- **personality** — Add Curious, Sad and Mischievous. Acceptance: distinguish the three expressions in motion and at rest, listen to each voice and verify the bare and helmeted faces, expression controls and return to neutral.

- **posture** — Allow an idle cat to lift its haunches, crouch and sweep the tail. Acceptance: check planted feet, neutral recovery and both equipment states.

- **stitch** — Add a little X below the tail. Acceptance: check contrast on light and dark coats and attachment as the cat walks and sits.

- **coats** — Explore procedural coats beginning with a black kitten with a lion-like mane and a few white hairs on the lower back. Acceptance: inspect the front and back, compare adjustable patterns in motion and check the original cat still opens as before.

- **longhair** — Add a long-haired black kitten with independently adjustable ear tufts, body fur and plumed tail. Acceptance: inspect the silhouette in motion, the wrapped tail, the visor and the original short coat.

- **salem** — Add a warm black kitten preset from a portrait, with gold-green eyes, tall ears, a swept chest ruff and fine silver back hairs. Acceptance: compare with Longhair and check the gaze, expressions, back view and space kit.

- **tuxedos** — Give Felix and Mezi separate coat presets. Acceptance: distinguish Felix's tiny moustache and crescent chin from Mezi's blaze and amber and blue eyes. Check the markings and gaze in motion and under glass.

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
| stretch | done |
| yawn | done |
| reactions | done |
| attitude | done |
| personality | done |
| posture | done |
| stitch | done |
| coats | done |
| longhair | done |
| salem | done |
| tuxedos | done |

<!-- tri:review version="1" scope-hash="69bbda9231917efedbe7eaa02d74360669283ed0286b4bd2e4acfbf277fe5da7" reviewed="2026-12-16" reviewer="agent" -->
<!-- /tri:review -->

## Delivery progress

- [x] 2026-12-16 — Checked Felix and Mezi from the front and side, in motion poses, sitting and wearing helmets. Verified the preset buttons, eye colours and whisker clearance.

- [x] 2026-12-16 — Checked Salem beside Longhair in the coat studio, including his seated expressions, silver hairs, folded ruff and space kit.

- [x] 2026-12-15 — Added Longhair to the coat studio. Checked the ear tufts, shoulder and hip fur, tail plume, seated and curled poses, a striped coat and space kit fit.

- [x] 2026-12-15 — Inspected Little lion, Tabby, Calico and Peach in the offline viewer. Checked the back view, variation controls, mobile layout and visor fit.

- [x] 2026-12-15 — Checked the under-tail X on walking, seated and standing cats. All 30 study tests passed.

- [x] 2026-12-15 — Checked the new hip and tail weights in both bare and equipped standing poses. All 29 study tests passed.

- [x] 2026-12-12 — Built and checked the [standalone study](/projects/brep-poc/studies/capsule-kitty/README.md). Visual acceptance remains open before animation or integration.
- [x] 2026-12-12 — Replaced the two-piece shape with a single rising loft. Checked the bare silhouette and refitted the space kit.
- [x] 2026-12-12 — Joined the legs to the sampled loft. Verified the mesh across all 28 combinations of pose, equipment and girth and inspected the leg transitions from below.

- [x] 2026-12-12 — Added a walk cycle, belly wobble, tail follow-through and independent pupil jiggle. Checked paw contact, helmet clearance, the slim and chunky silhouettes and motion controls.
- [x] 2026-12-12 — Added the bounding run. Checked staggered paw contact, suspension, boot clearance and the bare and equipped silhouettes.
- [x] 2026-12-12 — Added a jump. Checked the flight arc, paw contacts, belly rebound, eye motion and space kit fit. Inspected the slim, heavy and equipped cats through the cycle.

- [x] 2026-12-12 — Added Idle and Sit. Checked blinks, glances, independent ear flicks, breathing, seat and paw contact, the folded leg blend and the fit of the helmet.

- [x] 2026-12-12 — Connected Idle and Sit with a reversible move. Checked planted support, intermediate folds, the return to standing, fitted gear, timeline controls and reversing during playback.

- [x] 2026-12-13 — Added Loaf and checked the tuck, sleepy eyelids, breathing, return to standing, boot clearance and playback in both directions.

- [x] 2026-12-13 — Added the wake-up stretch. Verified rolling paw contact, smooth shoulders, equipment clearance, sleepy eyes, recovery and replay. Inspected the slim and heavy builds and the equipped silhouette.

- [x] 2026-12-13 — Added the sleepy yawn. Checked that the tongue stays attached, the cheeks lift, the eyes reopen after the tongue retracts and the original expression returns. Inspected both muzzle styles and the helmet in Face view.

- [x] 2026-12-13 — Added Excited, Awe, Angry, Happy and Goofy. Reviewed their calls, both muzzle styles, eye contrast and helmet clearance. Checked mute, replay, neutral and sleep transitions.

- [x] 2026-12-13 — Added Scared, Suspicious and Smug. Inspected both muzzle styles, helmet clearance, the flinch, glance and wink. Verified the three calls, replay, mute and neutral.

- [x] 2026-12-13 — Added Curious, Sad and Mischievous. Checked the tilt, tear, grin and three voices, including replay, mute, reset and space kit fit. Reviewed the recorded gestures and adjusted the soundtrack to match.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.
