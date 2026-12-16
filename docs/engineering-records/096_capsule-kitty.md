---
type: EngineeringRecord
title: "Parametric capsule kitty study"
description: "Dated decisions, findings and evidence for Parametric capsule kitty study."
timestamp: 2026-12-12T00:00:00Z
tags: [engineering-records]
record_id: er-096
scope_history_schema: 1
plans:
  - /docs/plans/096_capsule-kitty.md
performance: []
---

# Engineering Record 096: Parametric capsule kitty study

Plan: [PLAN-096](/docs/plans/096_capsule-kitty.md).

## 2026-12-12 — Starting

**Goal.** Make a new adjustable cat that can be compared with the reference in the same pose.

**Open decisions and assumptions.** See the current scoped review in [the plan](/docs/plans/096_capsule-kitty.md).

**Checks.** CAD, assembly, rendering and export checks are recorded below.

## History

**[decision]** Keep the rounded head independent from the torso. Use a common pose and attachment layout for the bare and equipped versions. Check the appearance before replacing any existing cat.

**[action]** Added an [offline study](/projects/brep-poc/studies/capsule-kitty/README.md) with a CAD torso, head, ears, paws, visor and tanks. Procedural limbs, tail, face and harness share the layout. The two poses are static. Coat changes use material masks.

**[finding]** In the first captures a front paw hid behind the chest and the wide torso clipped the collar. Extended the stride and moved the head and collar forward with girth. Adjusted the framing after checking the largest combination.

**[verification]** The part verifier reported a valid solid with the expected bounds and volume 9,632,400 mm³ at default girth. All seven torsos and five shared parts passed solid and tessellation bounds checks. Three layout and assembly tests, strict study type checking and the library build passed. The repository records check separately flagged existing issues in plans 081, 087 and 088.

**[verification]** Headless Chromium exercised the sliders, coat, kit, view reset and PNG download. Inspected the bare, equipped, slim and wide renders. Local evidence only in `artifacts/capsule-kitty/`, regenerate with `node projects/brep-poc/studies/capsule-kitty/build.mjs` followed by `node projects/brep-poc/studies/capsule-kitty/capture.mjs`. Visual approval remains with the owner.

**[debrief]** Review the face and silhouette before animation. [Listen (0:43)](file:///D:/code/triangular-workspace/artifacts/speech/er-096-debrief.m4a) · [wav](file:///D:/code/triangular-workspace/artifacts/speech/er-096-debrief.wav). Local only, regenerate with `ae speech generate "<script>" --engine kokoro --voice af_heart --out artifacts/speech/er-096-debrief.wav` and encode as AAC with ffmpeg.

<details><summary>Script</summary>

> As of December twelfth, twenty twenty six, this is a first look at the new capsule kitty. I used the third picture as the main reference, with the big round eyes, pink nose, white paws and orange jetpack. You can turn the cat around, take off the space kit, switch between standing and running poses, and change the colour. Try moving the belly slider while keeping the overall size fixed. The face stays the same while the body gets wider and the harness moves with it. The decision for you is whether the face and silhouette feel like your original cat. I would settle that before working on the walk. One detail worth knowing is that these are two still poses. The existing game character is untouched, so we can keep adjusting this one without disrupting anything else.

</details>

## 2026-12-12 — Continuous silhouette

**[decision]** The owner clarified that the unbroken noodle silhouette in the full concept sheet is essential. This supersedes the independent head decision. Use the uncovered peach cat for silhouette review and keep the running tuxedo as an equipped variation.

**[action]** Replaced both shapes with one angled loft from rump to nose. The face is now an attachment frame. Repositioned the eyes, mouth, ears, visor and belt. Added a rounded bare leg profile and independent muzzle control. The default view shows the peach cat with the kit off.

**[verification]** The default part passed the BRep verifier as a manifold solid with one face and volume 13,401,491 mm³. The build checks for a single face across the full length at all seven girths and validates all eleven parts and their tessellations. Four tests, strict type checking and the library build passed.

**[finding]** The raised front boot crossed the visor on slimmer builds. Changed the stride and checked the leg and boot vertices against the spherical visor cap and main rim in both poses at every girth. Local views include `peach.png`, `side.png`, `slim.png`, `wide.png` and `orbit.png` in the same evidence directory. Owner visual review remains open.

## 2026-12-12 — Leg transitions

**[decision]** Keep the single capsule loft as the shape guide. The owner liked the continuous head but flagged the visible leg seams. Join the legs to the sampled CAD surface in the display mesh, keeping boots optional.

**[action]** Sampled transverse rings on the seven CAD meshes and extended the edges of four openings down to the feet. Catmull-Clark subdivision blends the hips and shoulders. The coat markings follow the new surface. The preview now allows inspection from below.

**[finding]** A fixed attachment pinched the raised front leg in stride. The openings now follow the pose, and the planted bare paws stay flat. Mesh connectivity varies between poses. Animation needs a separate rigging decision.

**[verification]** Five tests and strict type checks passed. All 28 combinations have one connected closed skin, opposing edge pairs and smooth normals at the joins. Inspected the standing profile, slim and wide builds, running cat, boots and both underside views. Headless preview controls and PNG export passed. Local evidence includes `peach.png`, `side.png`, `belly.png`, `belly-run.png` and `orbit.png` in the same evidence directory.

**[finding]** The standing blue-grey cat showed a bulge just above the back socks. The upper leg widened by 9 mm in radius and sat 5 mm behind the paw axis, causing a sudden change of slope.

**[action]** Reduced the widening to 2.5 mm and aligned the rear leg rings closer to the paw. Preserved the front legs, belly openings, paw positions and sock boundaries.

**[verification]** Six study tests passed. The new test measures the rear outline at three heights on both standing hind legs for all seven girths. The low three-quarter blue-grey view is reproducible as `hind-legs.png` in the local capture set.

## 2026-12-12 — Walking prototype

**[decision]** The owner asked to proceed with the walk and add googly eye movement. Deform the standing skin continuously and retain the existing running pose as a still.

**[action]** Bound the standing mesh to four paw tracks and a moving upper body. The girth controls step length, cadence, body roll and belly movement. Local rest coordinates hold the markings in place. The gear restrains the extra belly movement. Pupil highlights travel with the pupils, with a different periodic spring response on each side. The owner can pause, scrub, slow down or turn off pupil movement.

**[finding]** At 80% and 90% belly the raised front boots intersected the visor rim. Shifted the boot tracks rearward and lowered the lift for those two builds while preserving ground velocity.

**[verification]** Ten tests and strict type checking passed. The tests cover the walking cadence and contact, continuity across the cycle, flat soles, smooth leg transitions, boot clearance, pupil travel and return to rest. Inspected the slim, regular, heavy and equipped poses. The walk is procedural and in place. Locomotion across terrain and an animated run are outside this study.

**[verification]** The headless browser exercised pause, scrubbing, motion sliders, face view, pose switches and PNG export. The library build passed. The narrated comparison is local under `artifacts/videos/capsule-kitty/run-WGxRBA/demo.mp4` (15 seconds). Rebuild with the recipe in the study README. Records validation still flags unrelated plans 081, 087 and 088.

**[adjustment]** Reduced the default pupil jiggle from 100% to 75% after visual feedback. Both pupils now travel about a quarter less at peak displacement. The slider still covers 0–150%. Future recordings use this default in all three shots.

## 2026-12-12 — Bounding run

**[decision]** Add a second continuous gait on the standing skin. Preserve the original still running pose and the gentler 75% pupil setting.

**[action]** Staggered the two front contacts and the two hind contacts. The cat pitches forward onto its paws and pushes into a suspended stretch. Heavier builds spend longer on the ground and take shorter, lower bounds. The paws and boots tilt in the air and level out for contact. The run shares playback controls with the walk.

**[finding]** When the paws came together, the slim equipped cat folded at the underside. Distributed the compression over a longer section of the belly and adjusted the timing of the bare belly rebound. Shifted the slimmer cats' front boot tracks away from the rim.

**[verification]** Eleven study tests and strict type checking passed. The tests sample all seven girths for footfall order, ground speed and flight. They also check the boot clearance, planted soles and smoothness of the moving skin on representative builds. The headless browser exercised gait changes, pause, scrubbing and export. Inspected the side views in `artifacts/capsule-kitty/run-*.png`. The two movement cycles are still in place and separate from the production actor.

**[verification]** The library build passed. The narrated run comparison is local at `artifacts/videos/capsule-kitty/run-2PdeNg/demo.mp4` (17.8 seconds). It shows the peach cat, the heavy cat at half playback speed and the equipped tuxedo. Records validation still reports unrelated plans 081, 087 and 088.

**[decision]** The developer approved the current look after reviewing the run. Keep the continuous silhouette, leg blends and 75% pupil jiggle as the visual reference for future work.

## 2026-12-12 — Jump

**[decision]** Add a separate in-place jump to the approved study. Keep the standing shape, existing gaits and default eye setting. Use a lower arc and more belly movement for heavier builds.

**[action]** Matched the push and catch speeds to a parabolic arc. The front paws lift first and touch down first. The belly, tail and pupils settle after the feet stop moving. The cycle returns to the standing pose. Choosing Jump starts at the beginning and respects paused playback.

**[finding]** At full tuck the belt hung below the slim belly. The skin beneath the strap now follows the tank assembly during the jump. An extra allowance for large cats keeps the helmet in the clean frame. The paw tracks return to exact zero to avoid residual toe rotation on contact.

**[verification]** Fourteen study tests, strict type checking and headless capture passed. The tests cover the arc, contact order, return to rest, pupil response, belt fit, paw clearance and leg smoothness. Inspected the bare crouch, push, apex, catch, heavy rebound, slim boots and largest equipped build in `artifacts/capsule-kitty/jump-*.png`. The viewer remains separate from the production actor.

**[verification]** The library build passed. The narrated comparison is local at `artifacts/videos/capsule-kitty/run-i4jPv7/demo.mp4` (18.8 seconds, 360 captured frames). The records check still reports unrelated issues in plans 081, 087 and 088.

## 2026-12-12 — Idle and sit

**[decision]** Keep the still poses available and add separate standing and seated idle loops. Preserve the uninterrupted profile and the quieter pupil movement.

**[action]** Bend the sampled loft through a circular arc so the seated muzzle stays level. Move the rear openings around the sides of the body, relax the folded leg rings and retain the original coat coordinates. Move the jetpack forward and tilt the helmet to match the raised chest. The two poses share an idle cycle with breathing, small turns, a tail sweep, separate ear flicks and two blinks. The eyelids cover the eye surface and clip the pupils and glints. Switching to the seated mesh is immediate.

**[finding]** The first seated fold pinched above the socks. Moving the hip opening forward and broadening the folded thigh removed the sharp reversals. A floor-contact test caught the breathing motion pushing the rump through the floor. The breath now fades out over the planted region.

**[verification]** All 16 tests passed, including connectivity and normal checks on 42 combinations of pose, gear and girth. Strict type checking and headless viewer capture passed. Inspected the standing blink, seated face, folded legs, largest equipped build and slim helmet fit. The narrated comparison is local at `artifacts/videos/capsule-kitty/run-Ipeduq/demo.mp4`.

## 2026-12-12 — Sitting down and getting up

**[decision]** Connect the approved standing and seated loops in the viewer. Preserve the idle expression and support changing direction during the move. Keep paused pose selection immediate.

**[action]** Resampled the curved loft around the hips to keep standing and seated vertex order identical. The torso and the coat interpolate together, with a volume correction midway under the belt. Front and rear steps alternate. The back paws move under the body, the tail sweeps to one side and the belly rebounds after touchdown. The posture slider pauses independently of the idle phase.

**[finding]** Early versions pinched the skin between the front legs and let the largest rump float above the floor. Fading the paw correction across the centreline and restoring the contact patch after subdivision fixed those issues. The slim cat needed extra helmet clearance midway through the fold.

**[verification]** All 17 tests and strict type checking passed. The transition test checks the return to standing, repeatable midpoints, planted paws, floor clearance and surface normals at three girths with and without gear. The first volume correction pinched the slim haunch during the tuck. Keeping the correction on the back and taking up the slack in the strap fixed that fold. Reviewed the updated profile and slim kit in `artifacts/capsule-kitty/tuck-*.png`. The headless browser verified pause, reversal during playback, full travel in both directions and scrubbing. The library build passed. The workspace records check still reports issues outside this study in 081, 087 and 088.

**[verification]** Reviewed both directions on the peach, half-speed heavy and equipped cats in `artifacts/videos/capsule-kitty/run-nsxcfZ/demo.mp4` (20.63 seconds, 394 source frames, narrated).

## 2026-12-13 — Sleepy loaf

**[decision]** Extend the rest controls with a reversible tuck into a sleepy loaf, retaining the continuous capsule and the existing standing and seated poses.

**[action]** Extended the posture slider through standing to a negative endpoint for Loaf. In the bare pose, the seven rings of each leg nest under the corresponding shoulder or hip. They retain the same mesh connectivity during the tuck. The tail comes around to the side. Both eyes droop, peek open briefly and then stay closed. Breathing slows to one cycle per idle loop.

**[finding]** Compressing the standing legs vertically left a pair of flat feet poking out in profile, especially at 140% girth. Nesting the loops into the underside instead preserves the capsule silhouette. The equipped cat uses a shallower 39 mm drop to clear the visor and boots. The skin under the strap follows the pack to prevent a gap.

**[verification]** All 19 tests, strict type checking, the headless browser capture and the library build passed. Checked the sleep cycle, support, strap and visor clearance, and compared the skin at matching points in both directions. Inspected the profiles, slim and heavy cats, and the largest equipped cat in `artifacts/capsule-kitty/loaf*.png`. Reviewed the narrated `artifacts/videos/capsule-kitty/run-lRgPoV/demo.mp4` (21.37 seconds, 398 source frames). The workspace records check still reports unrelated issues in 081, 087 and 088.

## 2026-12-13 — Wake-up stretch

**[decision]** Give the full loaf a stretching wake-up and keep the short return for an interrupted nap. Make the stretch replayable in the viewer.

**[action]** The Stretch button replays the wake-up from the loaf, or holds full extension if paused. During playback, waking after a complete nap follows the same path. Selecting Loaf partway rewinds the stretch. The tail unwraps as the hips lift, the eyes squeeze closed and the torso settles after the front feet draw back.

**[finding]** Extending the front legs from their standing openings pinched the underside of the chin. Moving both openings forward along the sampled loft and rotating the leg loops into the new direction fixed the fold. The paws roll onto the toes, so the contact height is corrected throughout the blend. The bare cat reaches 168 mm forward. The suited cat reaches 34 mm with a shallower bow to clear the helmet rim. The ears tuck slightly inside the glass.

**[verification]** All 21 tests, strict type checking and the library build passed. Reviewed the profiles and equipment in `artifacts/capsule-kitty/stretch*.png`. The first headless capture reached the replay check, where the slider rounded to zero before Idle became active. Re-ran the browser controls with the check waiting for Idle and asserting the final slider value and button states. Reversal, pause, scrub, recovery and portrait export passed. Sampled the ear tips against the visor during the stretch. Reviewed the narrated `artifacts/videos/capsule-kitty/run-aVNDjY/demo.mp4` (21.03 seconds, 417 source frames). The records check still reports unrelated issues in 081, 087 and 088.

## 2026-12-13 — Sleepy yawn

**[decision]** Time the yawn to the wake-up stretch so it can be replayed, paused and reversed with the paws.

**[action]** Open the mouth as the paws draw back and the chin lifts. Raise the nose and cheeks, hold the eyes closed, then retract the tongue before opening the eyes. Project the dark opening onto the continuous skin in face coordinates. Face view follows the chin through the bow and rise.

**[finding]** The first tongue looked attached from the front but floated clear of the slim chin in profile. Set the root deeper into the chin, added a shallow central groove and checked the surface crossing with a ray through the tongue. The timing test caught the tongue staying fully extended just as the mouth started to close. Both now begin to retract together.

**[verification]** Passed all 23 study tests, strict TypeScript checks, the headless playback and export checks, and the library build. Inspected the close-ups and profile in `artifacts/capsule-kitty/yawn*.png` and reviewed the narrated `artifacts/videos/capsule-kitty/run-EZWN3d/demo.mp4` (22.83 seconds, 363 source frames). The workspace records check still reports issues in unrelated plans 081, 087 and 088.

## 2026-12-13 — Expressive faces and cat voices

**[decision]** Bruno requested five fresh reactions. Layer these onto the approved kitty in the standalone viewer. Generate a short voice locally per reaction and start audio only on a deliberate button press. Keep the original expression available and let sleep and yawning have the face to themselves.

**[implementation]** The existing eye globes carry two movable catchlights, changing pupil sizes and angled or curved lids. Animated mouth shapes follow the chin. Goofy uses the yawn tongue with a smaller, off-centre pose. The expression clock is independent of gait speed. Idle and Sit add body motion. A 24 kHz synthesizer produces short calls from a pitched source, filtered noise, three moving resonances and amplitude pulses. Web Audio starts on selection and stops the previous call on replay.

**[finding]** The smiling lids were hard to see on the charcoal coat. They now use a lighter seam on dark fur. The first voice pass sounded whistle-like, so the calls gained more harmonics and a slower vowel opening. In the initial video, rebuilding each cat after its narration started made the face late. Preparing each change before the next label keeps the expression and call together.

**[verification]** A vertex check caught the flattened ears crossing the visor by up to 2 mm. The ears now tuck slightly as they flatten inside the dome. All 26 study tests passed, along with strict TypeScript, the two headless preview checks and the library build. Reviewed the five calls and faces in `artifacts/videos/capsule-kitty/run-1hi10U/demo.mp4` (21.33 seconds, 441 source frames). The workspace records check still flags unrelated plans 081, 087 and 088.

## 2026-12-13 — Scared, Suspicious and Smug

**[decision]** Expand the expression controls in the same offline study. Use a startle, a sideways glance and a wink to distinguish the three even with the sound muted. Keep the earlier reactions and unposed face available.

**[implementation]** Scared pulls the pupils in, folds both ears, trembles and shows two small teeth during a high squeak. Suspicious follows a target across the face in two beats with uneven lids and a rising second note. Smug lifts its chin, closes one eye and reopens it to a half-lidded smile while the meow fades into a purr. Both lids share a curved seam during the wink. The highlights drop with the upper lids to keep them visible.

**[verification]** All 27 study tests, strict TypeScript, the headless expression capture and the library build passed. Inspected the two face variants and listened to all three calls. The recorder captured the screen later than the audio cue. For `artifacts/videos/capsule-kitty/run-dwdB3l/reactions.mp4` (13.73 seconds, 285 source frames), remixed the three narration tracks at 425, 4810 and 9575 ms to match the observed motion, keeping the recorded video intact. The records check flags unrelated plans 081, 087 and 088.

## 2026-12-13 — Curious, Sad and Mischievous

**[decision]** Extend the offline study with a listening tilt, a teary pout and a little fang peeking out of a grin. Give each a call and a readable held pose for portraits.

**[implementation]** Curious looks up and follows an imaginary target in two beats. The rising trill follows the eyes. Sad lowers its ears, raises the inner corners of its eyelids and grows a single bead at the edge of one eye during a descending meow. Mischievous darts a glance sideways and breaks into a one-fang grin. The jaw and body pulse to three notes. The preview includes all eleven expressions plus Neutral.

**[verification]** All 28 study tests, strict TypeScript and headless expression checks passed. Reviewed the bare and helmeted portraits and moved the tear just above the whisker. The three audio cues in `artifacts/videos/capsule-kitty/run-L4er14/reactions.mp4` (13.73 seconds, 273 source frames) start at 320, 4840 and 9540 ms to follow the captured motion. Reviewed the frames and listened to the final mix. The workspace records check still flags unrelated plans 081, 087 and 088.

## 2026-12-15 — Idle posture

Blend a signed hindquarter lift and a tail sweep into the standing frame before terrain fitting. Leave facial timing and paw choreography to the caller.

Compared a bow and a squat against the same neutral reaction at rest. The initial assertion compared against an unposed frame and distinguished negative zero roll from zero. All 29 tests passed after comparing like poses. Reviewed bare and equipped renders in a consumer preview.

## 2026-12-15 — Under-tail stitch

Anchor two short rounded strokes to the moving rump so that the tail can swing independently. Use a lighter thread on dark fur.

Checked the attachment point and surface normal through a walk and sit at 80%, 100% and 140% girth. Inspected the peach, charcoal and blue-grey portraits, including the space kit. All 30 study tests passed.

## 2026-12-15 — Flat coat marking

Replaced both raised strokes and their per-frame attachment with an antialiased X in the coat shader. The rear depth check keeps the marking off the face. The same colour contrast and placement now use the existing coat coordinates on bare and equipped cats.

## 2026-12-15 — Procedural coats

Keep the original viewer and add a second entry to the same study that starts with a black kitten. Use neutral coat coordinates for markings and a face-mounted ruff for silhouette. Keep the ruff optional and compress it under the visor.

The initial render had a dotted border at the hair bounds. Computing the feather width before the branch removed it. Limited the outer hairs to the lower back after checking all 99 variations. Swept the helmet tips forward for the seated pose. The four focused tests passed, including visor clearance at three girths. Checked the viewer in headless Chromium on desktop and at 390 × 844, and type-checked the preview and specs.

## 2026-12-15 — Long-haired kitten

Use swept locks to match the mane. Follow the existing ear flicks, skin and curling tail. Keep the short-haired presets available for comparison.

The first regular rows looked like scales. Concentrated the locks on the shoulders and haunches, blended their shading toward the skin and left the six white hairs exposed. The suit covers the side locks. The ear brushes tuck inside the visor. The plume uses the tail curve's moving frame and compresses against the floor after the tail rotates.

The full study passed 34 tests before the silhouette refinements. Rechecked the four focused coat tests after tuning, including independent controls, recovery from a curled tail and visor clearance. Type-checked the preview and specs.

## 2026-12-15 — Salem

Keep the portrait as a selectable preset alongside Longhair. Preserve the capsule silhouette and reuse the existing face rig for the kitten's gaze, ear turns and expressions. Keep reference photos out of the viewer and repository.

2026-12-16 — The coat studio opens on Salem. Features can be mixed with other coat patterns. The hazel iris follows the pupil direction and the chest locks share the tail's floor contact calculation after a low stretch exposed clipping. Inspected the seated portrait, goofy and mischievous expressions, back, loaf, space kit and preset switching. Type checking and six focused study tests passed.

## 2026-12-16 — Felix and Mezi

Use the existing coat coordinates for two short-haired tuxedos. Keep the chin and moustache flush with the moving face. Match Mezi's eyes to the portrait as viewed head-on, amber on the viewer's left and ice blue on the right. Keep the photos out of the study.

The presets share the moving iris shader with Salem. Each eye has its own tint and halo. The white markings toggle controls the bib, face and socks together. A seated preview exposed a line on Felix's folded back foot, so the front and rear sock heights now blend across the leg coordinates. Verified the preset switches, motion poses, reactions and visor portraits in the offline viewer. Type checking and seven focused tests passed.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
