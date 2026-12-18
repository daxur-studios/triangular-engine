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

## 2026-12-15 — Character workshop

The concept drawing and three existing image-to-3D examples suggested a smaller head and longer legs on Shaggy. In the front drawing, hair spans about 31% of the figure's height. The three examples measured 31.5–32.7%, compared with about 40% in the original study. A small offline search over 24 pairs favoured 91% head size and 66 extra leg units on each example. This was the longest leg option in that search. Front silhouette overlap rose from about 67–69% to 77–79%, while side overlap remained around 60%. Keep all three proportions selectable, including the original and a drawing-inspired 81% head with 44 extra leg units. The measurements guide silhouette choices and do not establish a preferred style.

The offline workshop uses the existing CAD lofts and animated display geometry. No generated model or fitting tool is required at runtime. Scale at the collar, extend the legs above planted ankles, and turn the eyes, lashes and blink planes in a common frame. Shaggy, Windswept and Static share one lock pattern. Pigtails, Space buns and Double trouble share a scalp with adjustable ties. Keep the two original astronauts as defaults. Seed numbers regenerate initial choices. Versioned look codes restore edits as well.

The first extreme pose exposed a moustache crossing the low eye. Its position now follows eye size and asymmetry with the smile. Tests cover 1,000 seed round trips, edits and reset, both slider extremes on all six starting looks, eye clearance through seven idle samples and boot placement in walking and running poses. The 28 character and companion tests and strict TypeScript passed. Physics dimensions for the new variants remain outside the study.

The first browser check hit its 15-second navigation timeout. Show the actor first and generate thumbnails on successive frames with the same renderer. The rerun with a 90-second timeout passed in headless Chrome at 1280 × 820, 1024 × 720 and 390 × 844. It covered seed replay, proportion changes, reduced motion, gait selection, zoom, appearance edits, invalid codes and reloading an edited look. The phone capture showed controls through the bottom of the sticky preview, so the mobile background is now opaque.

## 2026-12-15 — Three more hairstyles

The workshop now has nine starting looks. Bob cut uses broad curved sections with a blunt fringe and adjustable length. Curly afro distributes 65 individually shaped rolls around the head, with a lift control. Ponytail fans seven locks from a single angled elastic in the suit accent colour. The fringe stays fixed while the ends of the bob sway. The curls follow head turns with a small delay and the ponytail swings more freely. These are procedural display meshes on the existing CAD face.

The original seed range still selects from the same six looks. Shuffle uses a new seven-digit range for all nine. Try 1000103, 1000010 and 1000041 for a teal bob, orange curls and a dark ponytail. Saved C1 codes retain their field order and offsets.

Eye clearance checks exposed the underlayer at the temples and one low curl with close-set eyes. Recessed the underlayer and raised the front curls. A rear view at minimum lift showed exposed scalp, so the lower end of the lift control now compresses less. The cut rises at the nape to leave more room for the pack. Inspected front, oblique, profile and rear views. All 31 character and companion tests passed, including eye clearance at both extremes for seven idle samples and one running pose. Strict TypeScript passed.

The headless workshop capture passed at 1280 × 820, 1024 × 720 and 390 × 844. Checked the new controls, run poses, reset and phone gallery alongside the seed and code checks. Rebuild the offline preview and run the capture as described in the study README.

## 2026-12-15 — Facial hair and accessories

Fit the concept sheet accessories on the animated head. Keep the original seeds and codes usable. Use the existing hair palette for facial hair and the suit accent for equipment.

The Gear tab combines four facial hair choices, three eyewear choices and a radio switch. A wider moustache sits above a lowered smile. Ten tapered locks wrap around the chin. The frames track eye spacing and tilt, with the rim radius capped by the available bridge width. Goggles rest on the fringe. A side view showed the bunches hiding the radio, so pigtails use the upper part of the tie arc while the cups are fitted. The antenna can still pass behind the hair.

Keep earlier shuffles unchanged below two million. The next million includes equipment. New combinations use C2 codes, retaining the old field order with eyewear and radio appended. Original combinations still export C1. The additional parts are procedural render geometry and add no physics or CAD dependencies.

Checked 1,000 seed round trips, live edits, eye clearance during idle and running, and visibility of the smile through the beard at both ends of the eye size, spacing and goofiness controls. The first pass caught the temples and ear pads touching enlarged eyes. Bowed the temples outward and moved the ear pads back. All 41 character and companion tests and strict TypeScript passed, including both the original curled moustache and a full set of gear on every cut.

Headless Chrome passed at 1280 × 820, 1024 × 720 and 390 × 844. Checked the pigtail pilot (seed 2000000) on the phone layout, a running astronaut with curls and headphones on the compact layout, and an edited C2 look through reset, reload and the code dialog.

## 2026-12-15 — Crew expressions

Use a temporary expression alongside the gait. Keep the recipe and gallery portraits independent of the performance. Preserve the automatic wave and jump smile when the caller leaves the expression at its default.

Excited opens a two-tooth grin and enlarges the pupils. Terrified shrinks the pupils and trembles. Delighted curves the closed lids and nods with the laugh. Clueless tilts the head, drifts each pupil independently and pokes out a tongue. The beard drops with the jaw. The pose is sampled from the playback time, including when paused. Choosing another character keeps the selected expression. Reloading a look from the URL starts in Natural.

Checked three-quarter, front and side views with and without accessories. Lowered the frightened mouth to leave space below the nose. All 43 character and companion tests passed, including mouth visibility with all facial hair options, repeatable poses, unchanged foot transforms and release to natural reactions. Strict TypeScript and the library build passed. Headless Chrome exercised the expression controls, saved codes and motion at 1280 × 820, 390 × 844 and 1024 × 720. The workshop capture in the study README reproduces the four close-ups.

## 2026-12-15 — Character voices and four more expressions

Slanted upper lids keep the scowl, side-eye, worried eyes and smirk visible even under a fringe. The pupil and its highlight use the same opening as the white of the eye. Both lids meet at the original blink seam. The selected expression stays independent of motion and saved looks.

The eight reactions have short wordless voices. Each syllable uses a pitch curve, breath and three moving vowel resonances. Head size and Goofiness affect pitch. The same syllable timings drive the mouth and beard while playing. Sound starts off, pauses leave the face still and selecting a new expression fades out the previous call. The shared character code can still run without a browser audio context.

All 44 character and companion tests and strict TypeScript passed. Checked facial hair visibility at both ends of the jaw movement and listened to the synthesized calls. Headless Chrome exercised the eight calls, repeat, interruption, mute and silent reload. Reviewed phone and desktop views of the workshop with gear.

## Portrait preset

The portrait uses the existing workshop rig. Keep the cap and glasses independent and preserve earlier crew recipes. No photographs ship in the study.

2026-12-16 — Bruno starts in a six-panel black cap with a swept, highlighted crop underneath. The wire frames track the eye spacing. The cap and pilot goggles occupy the same space, so choosing one removes the other. Trim combines a swept moustache with pigment on the moving face for the jaw and lip patch. The new seed range starts at 3000000. The workshop uses C3 for the new features and retains C1 and C2 for older looks.

All 27 workshop tests and strict TypeScript passed. Checked front, side and oblique renders, full-body framing and a phone-width run with the mischievous expression. The first pass let an outer lock touch an enlarged eye and generated conflicting headwear. Raised the outer locks and made the headwear choice exclusive in the generator and controls.

2026-12-17 — Bruno now starts with a small goatee, a thinner moustache, brown eyes and a relaxed half-smile. The new facial hair choice uses a separate value so saved Trim recipes still select the original beard. Existing shuffle ranges are unchanged. Inspected both looks from the front and side, checked the phone controls and tested the resting gaze after a reaction. Strict TypeScript and all 27 workshop tests passed.

2026-12-17 — The crop now follows the head surface around the ears and fades at the nape. Only the longer hair on top uses separate locks. Their roots share the taper colour and transition into highlights along the sweep. Adjusted the brim to meet the cap at the temples. Checked front, profile and rear renders, alternate dyes and both volume limits. Strict TypeScript and all 28 workshop tests passed.

2026-12-17 — Bruno wears a skin fade. The blend now starts at bare skin above the ears and dips towards the nape. The mid height is a visual choice for this portrait. The forehead edge, highlighted locks and facial hair remain independent of the fade.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
