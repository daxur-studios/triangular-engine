---
type: EngineeringRecord
title: "Capsule human silhouette study"
description: "Dated decisions, findings and evidence for Capsule human silhouette study."
timestamp: 2026-12-13T00:00:00Z
tags: [engineering-records]
record_id: er-101
scope_history_schema: 1
plans:
  - /docs/plans/101_capsule-human-silhouette.md
performance: []
---

# Engineering Record 101: Capsule human silhouette study

Plan: [PLAN-101](/docs/plans/101_capsule-human-silhouette.md).

## 2026-12-13 — Starting

**Goal.** Isolate the effect of the jaw and neck on the capsule silhouette.

**Open decisions and assumptions.** Use the same relaxed stance on both sides. Keep the hairstyle, costume and facial landmarks fixed so that the comparison has one variable.

**Checks.** Check the lofts before meshing, then inspect the offline comparison.

## History

**[decision]** Use a fresh procedural assembly for this experiment. The earlier capsule and concept fitting work remains available. Profile preference is open.

## 2026-12-13 — Profile comparison

**[evidence]** The offline [study](/projects/brep-poc/studies/capsule-human/README.md) compares matched pairs at the same angle. The local viewer is `artifacts/capsule-human/humans.html`. The left jaw continues nearly straight down. The other pulls in under the smile, leaving the rim visible around a short neck. The latter is the initial recommendation for future head turns. Motion and helmet clearance remain untested.

**[verification]** The build checked four single-face solids and matched mesh coverage to their bounds. All three geometry tests passed for face alignment, smile contact, foot contact and matching landmarks. Strict TypeScript and the library build passed. The workspace records check still flags separate plans 081, 087 and 088.

**[visual review]** The first side and back views exposed sharp corners on the pack band and a plain patch across the back of the orange hair. Rounded the band to follow the pack, swept the hair towards each tie and separated the boots.

## 2026-12-13 — Face details

**[request]** The nose looks more shaded than the tiny bump in the turnaround. Simplify the ears and blend the nose into each head while keeping both neck options available.

**[decision]** Refine just the nose region of each tessellated head, reusing edge midpoints and preserving the original loft elsewhere. A 2.3 mm rise with a longer bridge fades into the cheeks. The eye shadows use the unmodified surface normals because the first render shaded the bridge so heavily that the nose looked concave. Each ear is now a single shallow cup in the skin material. The underlying CAD solids are unchanged.

**[verification]** All five geometry tests passed, including samples across both noses and checks that the ears sit partly inside the head. Strict TypeScript and the library build passed.

**[visual review]** The final headless capture passed. Front and three-quarter views show a soft highlight above the nose tip and slight shade below. The side views show a single small ear partly covered by the dark locks and more exposed below the pigtails. The eyes conceal the nose in exact profile.

## 2026-12-13 — Ear angle

**[decision]** Set each ear at 45° about its vertical axis, mirrored across the head. Thin the cup so that its front edge disappears into the temple while the rear rim remains visible. The previous cup was almost round in plan view, which limited the effect of rotation.

**[verification]** All five tests and strict TypeScript passed. Side rays on each ear of both pairs check that the front edge sits below the skin and the back rim projects at least 4 mm.

## 2026-12-13 — Shaggy’s hair

**[decision]** Sweep the fringe from an off-centre part and vary the length and direction of the locks down to the nape. Keep a gap around each ear. The first pass had sharp tips, so the last few millimetres now round off with a softer highlight. Both profiles use the same hair. Orange Pigtails retains the original taper.

**[verification]** Inspected the front, three-quarter, side and back renders in `artifacts/capsule-human/shaggy-hair.png`. The fringe overlaps part of one eyebrow and leaves both eyes clear. All six geometry tests, strict TypeScript and the library build passed. Tests compare lock bounds between profiles, check eye clearance and sample the visible ear rims from the sides.

## 2026-12-13 — Orange Pigtails

**[decision]** Sweep eight rounded curls out of each tie and turn their ends back into the bunch. Stagger the two tie heights and rotate the bunches in opposite directions. Overlap the sections down the part and sweep the fringe across the forehead. Keep the geometry identical across the neck profiles. Widen the face framing for this style on narrow screens.

**[visual review]** The first pass left a gap in one bunch and partly hid the ties. Moved the bunches out and added a low curl. The four-angle sheet in `artifacts/capsule-human/pigtails-hair.png` shows both ties and the overlapping locks at the back. In profile the lower curls cover part of the nearer ear.

**[verification]** Seven geometry tests, strict TypeScript and the library build passed. The hair clearance test now covers both characters. The study remains static.

## 2026-12-13 — Idle comparison

**[decision]** Keep both neck profiles available and drive them with the same timing. Preserve the original reference pose for stills. Animate the display assembly without changing the CAD solids.

**[implementation]** The ten-second loop moves the chest about the hips and the head about the collar. The gaze leads the turn. A shared curved opening on each eye masks the pupil and glint as the lids close. The fringe and curls pivot from their roots with delayed motion. Contact shadows follow their parent groups. Pause holds a pose during camera changes. Reset returns to the still comparison.

**[verification]** A loop test exposed a small residual hair angle at rest. Restricting the delay to the intentional turns restored the reference pose. All ten tests, strict TypeScript and the library build passed. Checked both profiles for matching movement, fixed soles, eye clearance and moving eye shadows at sampled times. A software capture timed out during the build. The final idle and static capture runs both passed in headless Chrome with D3D11, including reduced motion, reset and mobile layout.

**[visual review]** Reviewed the blinks, side views and tilted heads alongside the 14.27-second narrated comparison in `artifacts/videos/capsule-human/run-8Rc62t/demo.mp4`. The short neck keeps the chin distinct during the tilt. Both profiles remain available for review.

**[debrief]** Both astronauts now move in sync across the two neck designs. [▶ Listen (0:44)](file:///D:/code/triangular-workspace/artifacts/speech/er-101-debrief.m4a) · [wav](file:///D:/code/triangular-workspace/artifacts/speech/er-101-debrief.wav)

<details><summary>Script</summary>

> As of December thirteenth, twenty twenty six, both astronauts have their first idle animation. Shaggy and Orange Pigtails each have two versions. On the left the face flows straight into the suit. On the right there is a short neck. Both sides move in sync, so you can judge the shape during exactly the same head turn. Watch the eyes glance first, then the little bounce as the hair settles. The boots stay planted while the shoulders rise and fall. I prefer the short neck because the chin stays easy to see when the head tips towards the shoulder. Both choices are still open. One thing worth trying is to pause halfway through a tilt and drag the pair round to the side. Reset pose takes you back to the original still comparison. I would try a friendly wave next.

</details>

## 2026-12-13 — Companions

**[request]** Show the [cats from ER 096](/docs/engineering-records/096_capsule-kitty.md) following the humans, moving together and reacting to one another. Use the short neck for staging while keeping the profile comparison available.

**[implementation]** The offline `artifacts/capsule-human/companions.html` stages three six-second scenes. Shaggy and the peach cat alternate with Orange Pigtails and the tuxedo space cat. Both pairs trace a scripted curve, with the cat delayed and offset for visibility. Distance drives the stride cycles. The greeting includes a wave, excited response, staggered jumps and a happy sit. Cat face and shadow calculations use the inverse world transform so expressions remain attached during travel. Free navigation and obstacle avoidance remain outside the study.

**[verification]** Corrected the hip caps and head framing during the hop. A motion test led to a higher wave with separate wrist and palm rotation. Passed 28 cat tests, 10 human tests, 4 shared scene tests, strict TypeScript and the library build. Headless Chrome checked both pairs, sound toggle, scrubbing, pause, resume, reduced motion and the loop across desktop and phone layouts. The stance check measures travel along the path. Small lateral slip on curves remains possible.

**[visual review]** Inspected the staged poses and the narrated recording. Trimmed stray frames at the scene changes and the return to the first pair from the recorded sequence. The 17.6-second cut with narration and cat calls lives at `artifacts/videos/capsule-human/run-iHSoMS/moon-buddies.mp4`. The [study guide](/projects/brep-poc/studies/capsule-human/README.md) covers replay and capture.

## 2026-12-13 — External motion

The study accepts optional arm angles and boot and paw offsets in each model's rest space. A host can place the jump arc on the root and supply just the airborne pose. Both clay shaders support logarithmic depth. The human shader now scales its shadow radii and foot shading with the character. The original offline timelines still use their authored gait.

All 15 human and companion tests passed, including release of the external limb pose, paw ordering, metre-scale occlusion and original stride and wave checks. Strict TypeScript and the library build passed.

## 2026-12-13 — Ground contact

An optional local height function lets the host place the pair on a slope. The ankle tilts around the centre of the outsole, checks the rim and keeps the authored toe roll. Each soft pad follows its own local plane, while the cat's body samples the hill independently of the paw swing. Seated and resting poses retain their original bindings.

The companion spec checks sole and pad vertices on opposite compound grades, the raised foot and the return to level ground. All 16 astronaut and companion tests and 28 kitty tests passed along with strict TypeScript and the library build.

## 2026-12-13 — Physical leg bends

The external motion input accepts signed flexion in radians for each limb. The suit uses the angle and thigh-to-shin length ratio to place a knee between the hip and the final ankle after the sole has been fitted to the surface. The rounded tube follows both segments with a constant radius. Without a joint angle the authored motion stays available.

The cat keeps its continuous coat. The equal-length links give a signed bend that softens at high flexion and fades to zero above the paw and below the spine. The companion tests measure the two leg directions and ring diameters with a planted boot on a grade, check opposite folds on all four cat legs and verify release. All 46 study tests, strict TypeScript and the library build passed.

## 2026-12-13 — Boot roll

An external leg pose can now supply a toe angle in radians relative to the floor and a support weight. A positive angle lifts the heel and a negative angle raises the toe. As the foot bears weight, rotate about the corresponding rim point on the fitted slope. Shift the pivot back to the ankle through swing and release the height constraint in flight. The knee still solves to the final cuff position. Authored walks keep their own toe motion.

The companion test checks both boots at three pitch magnitudes on level and compound grades, including the edge position, swing clearance and the handoff to free rotation. All 19 astronaut and companion tests, strict TypeScript and the library build passed.

## 2026-12-13 — Companion paw roll

External paw poses can supply a toe angle and a support weight. The soft sock rolls over its curved contact patch while loaded. Calculate the low point from the actual pad vertices, then apply the local grade at the rotated coordinates. Blend back to the ankle as the paw rises. The original authored gaits keep their existing rotations.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
