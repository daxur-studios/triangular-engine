---
type: EngineeringRecord
title: "Playable Capsule Human Sandbox"
description: "Dated decisions, findings and evidence for Playable Capsule Human Sandbox."
timestamp: 2026-11-01T00:00:00Z
tags: [engineering-records]
record_id: er-079
scope_history_schema: 1
plans:
  - /docs/plans/079_playable-capsule-human-sandbox.md
performance: []
---

# Engineering Record 079: Playable Capsule Human Sandbox

Plan: [PLAN-079](/docs/plans/079_playable-capsule-human-sandbox.md).

## 2026-11-01 — Starting

**Goal.** Give the procedural capsule human a small playable proving ground: click to move, interact with a rock and chair, then scale to a selectable crowd and measure the real cost.

**Open decisions and assumptions.** See the current scoped review in [the plan](/docs/plans/079_playable-capsule-human-sandbox.md).

**Checks.** Record commands and observable outcomes. Keep functional, performance and human visual evidence distinct.

## History

## 2026-11-01 — Scope accepted

**Direction.** Keep gameplay use in a new `/capsule-human-sandbox` route, separate from `/character-studio`. Start with one human and a ground-point movement command, then add a visible pickup and sit/stand loop. Build crowd controls and performance/LOD analysis as later phases.

**Boundary.** Reuse the existing `CapsuleCharacterActor` and Plan 074's 1/16/48 diagnostic matrix before adding public engine gameplay APIs. The scene is a local demonstration, not a navigation, physics, or generic interaction framework.

**Open investigations.** The sandbox uses an app-level procedural seated pose because the current actor has no sitting locomotion mode; this avoids a public API change for a single prototype. Its body still overlaps the chair, so refine that pose locally and revisit a reusable actor mode if another consumer needs it. Whole-scene timings still do not attribute cost to individual parts; that remains open before choosing a LOD strategy.

**Checks.** Created the reciprocal Plan 079 / ER 079 pair and recorded the accepted scope. Implementation verification is recorded below.

Append dated findings, decisions, scope changes and verification. Do not erase earlier outcomes when a plan is superseded.

## 2026-11-01 — Playable scene and first interactions

**Change.** Added `/capsule-human-sandbox`, registered it in the demo index, and created a focused scene with a procedural human, click-to-move ground targeting, selectable 1/16/48 full-actor populations, a pick-up rock, and a chair with sit/stand. The seated pose is an app-level procedural override; no public character API was changed. Renderer draw-call and triangle counts appear as live diagnostics.

**Decision.** Keep the seated pose in the demo app for now. The local pose proves the interaction loop without expanding the public actor API; the visible chair/body overlap is a pose-quality issue, not evidence that a reusable engine state is needed yet.

**Verification.** `npx ng build demo-app` passed after the selected-state signal fix. `triangular docs records check` passed for 15 mapped and 22 legacy plans. The running demo page opened successfully, displayed the FPS panel and portal-lane controls, and rendered all three population sizes. Clicking Human 09 in a 16-character crowd selected them; clicking the ground then set that human to Walking. The rock was seen attached to the hand, and the chair interaction reached a seated pose; the new Sitting/Stand up state was confirmed. A visible 16-human snapshot showed 2,542 draw calls, 1,174,282 triangles and a 29.5 ms frame sample. A 48-human snapshot showed 7,582 draw calls, 3,521,930 triangles and a 68.2 ms frame sample. These were CPU-only in-app-browser observations, not controlled benchmarks or hardware baselines. The seated body overlaps the chair and needs visual refinement.

**Next.** Add the repeatable browser suite for point movement, pickup/drop, sit/stand and crowd selection. Use a device-specific 1/16/48 run before drawing performance conclusions or trying LOD; the current counts show that full-actor crowd rendering needs measurement and likely simplification.

## 2026-11-18 — Approved design to playable character

- **[finding]** The approved cream spacesuit and expressive pigtail heads are in Character Studio. The new body is a standing model. The sandbox already demonstrates movement, chair use and pickup on the earlier actor. See [ER 074](074_procedural-character-studio.md#2026-11-18--approved-full-body-spacesuit-in-character-studio) for the Studio verification.
- **[action]** Drafted a milestone tracker in [Plan 079](../plans/079_playable-capsule-human-sandbox.md#approved-capsule-human-v1-tracker) for bringing the new design into the sandbox. The first motion check is one clean walk with the approved model.

## 2026-11-19 — First walk on the approved Orange Pigtails

- **[action]** Added an Orange Pigtails walk mode to the playable sandbox. It uses the same cream suit and head builders as Character Studio. Distance traveled drives alternating planted boots and swinging sleeves. The walk slows into the original standing pose, and a second destination queues until the stop.
- **[verification]** All 12 focused Studio and walker specs passed, along with the library build. A live Chromium check clicked a 2.8 m destination, observed both boot lifts and held the contact boot within 0.1 mm across 34 sampled frames. The same check returned to the classic sandbox, exercised pickup/drop and sit/stand, switched to 16 humans, and reopened Orange Pigtails without browser errors. Local-only captures can be regenerated with `node artifacts/concept-turnaround/check-pigtail-walk.mjs`.
- **[next]** First walk is checked in the [tracker](../plans/079_playable-capsule-human-sandbox.md#approved-capsule-human-v1-tracker). The 45% checkpoint still requires running and smooth turns.

## 2026-11-19 — Swappable locomotion plugin rig & comparison harness

- **[decision]** Separated the approved Orange Pigtails rig from motion generation behind a fixed `CapsuleHumanPose` rig contract and a swappable `LocomotionPlugin` interface (with `GroundSampler` ready for rough terrain and a Phase-2 `ActionPlugin` + `PoseMask` slot reserved for interactions/dance). Kept this contract in `projects/demo-app` before promoting any public API into `triangular-engine`.
- **[action]** Upgraded `buildExperimentalPigtailBody()` with pelvis-pivoted torso rotation, collar-mounted `headSocket`, 3D limb bend vectors, sole-contact anti-clipping lift under boot pitch/roll, and hand prop sockets; added `setPigtailLag` secondary hair spring on `buildExperimentalPigtailHead()`. Implemented three comparable strategies (`baseline-distance`, `procedural-stepper`, `cartoon-keypose`), wired strategy buttons + deterministic 3-leg **Run course** + **3/4 cam** / **Side cam** + live slip/lift/speed telemetry into `/capsule-human-sandbox`, and wrote `MOTION_RACE_BRIEF.md` for independent agent entries.
- **[verification]** All 19 focused specs in `pigtail-sandbox-walker.spec.ts` and `experimental-pigtail-head.spec.ts` passed (`ChromeHeadless`). Both `npx ng build demo-app` and `npm run build:triangular-engine` succeeded with zero errors. Live Chromium check at `http://triangular-demo.localhost:4200/capsule-human-sandbox?character=orange-pigtails` confirmed zero console/page errors, visible FPS overlay, clean portal dock layout, strategy switching across all 3 plugins, 3-leg comparison course completion (`Step Planner` mid-course `Slip 0.0 mm · Lift 14.9 cm · Peak 1.24 m/s`; `Key-Pose Bounce` arrival `Slip 0.0 mm · Lift 14.0 cm · Peak 1.28 m/s`), `Side cam` / `3/4 cam` switching, and clean toggle to Classic sandbox and `/character-studio`.

## 2026-11-19 — Shaggy on the shared walk rig

- **[action]** Carried the [reviewed Shaggy proportions](074_procedural-character-studio.md#2026-11-19--capsule-parts-workshop) into the shared spacesuit builders. The sandbox Character picker switches between Shaggy, Orange Pigtails and Classic sandbox. Both spacesuit presets use the same walk strategies, course and cameras. The pose rig converts vertical world-space offsets using each preset's scale, so Shaggy's shorter suit keeps its boot contact and step lift.
- **[verification]** All 46 focused Studio and sandbox specs and the library build passed. The live Chromium check walked Shaggy to a clicked point, completed all three course legs on both spacesuit presets with Key-Pose Bounce, switched back to the Classic crowd controls, and checked the walk controls at 390 and 320 pixels without browser errors. The course recorded no planted boot slip or below-floor soles on either preset. Captures are local only. Regenerate with `node artifacts/concept-turnaround/check-shaggy-walk.mjs`.
- **[next]** Use a wave and a rock pickup to review the gloves in open-hand and gripping poses. The walk-and-run tracker still requires a run on the approved spacesuit.

## 2026-11-20 — Earth, Mars, and Moon gravity walks & hops

- **[action]** Extended `LocomotionCommand` and `ActionUpdateContext` in `capsule-motion-types.ts` with `gravity: number` (`GRAVITY_PRESETS`: Earth `9.81`, Mars `3.72`, Moon `1.62` m/s²). Enabled bounded airborne `position.y` lift, gravity-scaled pigtail secondary spring, and `maxAirHeightM` / `airborneSeconds` metrics in `pigtail-sandbox-walker.ts`. Upgraded both starter plugins (`procedural-stepper` with true ballistic crouch-launch-land physics and `cartoon-keypose` with 7-key Squash/Float/Cushion low-G curves), wired Earth/Mars/Moon buttons, `?gravity=` query param, and `Air` metric into `/capsule-human-sandbox`, and updated `MOTION_RACE_BRIEF.md`.
- **[verification]** All 31 focused specs in `pigtail-sandbox-walker.spec.ts` and `experimental-pigtail-head.spec.ts` passed (`ChromeHeadless`), covering Earth (`< 0.01 m` sole clearance), Mars (`> 0.03 m`), Moon (`> 0.12 m` and higher than Mars, `> 0.25 s` two-foot airtime), `< 1 mm` planted slip, zero below-floor soles, and mid-course Moon -> Earth switching. `npx ng build demo-app` exited `0`, and `npm run triangular -- docs records check` had zero errors on Plan/ER 079. Live DevTools browser verification is pending (Chrome remote debugging `DevToolsActivePort` was not active).

## 2026-11-28 — Neutral capsule human walk comparison

- **[decision]** Add a neutral look to the experimental sandbox rig so it can walk with the same proportions, face, and motion plugins as Orange Pigtails. Keep the existing astronaut presets available while checking neutral clothes and flat shoes on the same course.
- **[decision]** Let each footwear model supply its ankle height and sole contact samples. Use the rig's foot mounts for walk telemetry so the walker can work with either look.
- **[action]** Added Orange Pigtails (neutral) to the Character picker with a plain top, trousers, uncovered hands, and flat shoes. The same pose rig, face, and course can still be used with the astronaut look.
- **[verification]** The 40 focused walker and Character Studio specs passed in ChromeHeadless. The two outfits reached the same course marks on the same simulation frames with Key-Pose Bounce. Neutral soles passed the 2 mm floor contact tolerance at heel strike and toe-off, and measured planted slip stayed below 1 mm for the course. The demo spec type check and library build passed.
- **[verification]** The running sandbox completed three legs on both outfits through the Character picker and Run course controls with no page errors. The 24-second comparison has three narration clips. Video and audio decode cleanly. Evidence (local only, regenerate with `node artifacts/capsule-neutral/record.mjs`): `artifacts/videos/capsule-neutral/run-BRL0e8/demo.mp4`.
- **[rejected]** Bruno rejected the neutral preview because it broke the capsule human style. The change narrowed the rounded torso, shrank the hands and shoes, and introduced a visible neck. The floor-contact tests covered walking only. Character Studio had already rejected an earlier small teal body. See the [approved full-body blockout](074_procedural-character-studio.md#2026-11-18--approved-full-body-spacesuit-in-character-studio) and the local Orange Pigtails reference at `artifacts/concept-turnaround/orange-pigtails-full-body.png` (retained source concept art).
- **[decision]** Withdraw the preview. Use the approved capsule silhouette as the starting point for a future clothing study. Compare the front, three-quarter, and side views against the source art before building out another look.
- **[verification]** The sandbox and body source files match the pre-preview versions. The running demo rebuilt successfully, and the served sandbox bundle has the original picker and course with the rejected option removed. The earlier comparison is historical evidence. Its source changes are retained locally in `artifacts/capsule-neutral/rejected-preview.patch`.

## 2026-11-28 — Detachable jetpack

- **[decision]** Separate the existing jetpack as the first clothing study step. Use the Orange Pigtails full-body concept and the approved model as the baseline. Keep the suit, collar, silhouette, hands, and boots as authored.
- **[action]** Add a Jetpack toggle for Orange Pigtails and Shaggy in the sandbox. The whole pack attaches to the upper body and can come off during a course without rebuilding the character. Existing links open with the pack equipped, and `jetpack=off` opens with it detached.
- **[verification]** All 39 focused walker and Character Studio specs passed in ChromeHeadless. The new test compares the torso, collar, head, hands, and boots in the same frame with the pack on and off, and checks that reattachment restores the pack transform during the course. The spec type check and library build passed.
- **[verification]** The running sandbox completed all three legs with the jetpack off. Browser checks confirmed the toggle removes and restores the pack, the deep link starts with it off, Shaggy shares the toggle, and Classic has no toggle. The side views show the same fitted character with the pack on and off. Evidence (local only, regenerate with `node artifacts/capsule-jetpack/check.mjs` through the machine's test queue): `artifacts/capsule-jetpack/equipped.png` and `artifacts/capsule-jetpack/detached.png`.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-change id="SC-079-SANDBOX" date="2026-11-01" kind="addition" origin="requested" disposition="accepted" scope-ids="playable-sandbox,world-interactions,crowd-control,performance-cost-and-lod" -->

- Summary: Add a playable capsule-human sandbox with point movement, rock/chair interactions, crowd selection, and measured performance/LOD follow-up.
- Reason: The characters can currently be generated and reviewed but are not yet easy to use as game actors or evaluate as a crowd.
- Impact: Introduce a new demo route and a staged gameplay/performance effort that reuses Character Studio's actor and diagnostic matrix; keep studio creation and visual verification separate.
  <!-- /tri:scope-change -->
  <!-- tri:scope-change id="SC-079-VERIFY" date="2026-11-01" kind="addition" origin="requested" disposition="accepted" scope-ids="sandbox-visual-verification" -->

- Summary: Add deterministic browser visual-verification cases for movement, object interactions and crowd selection, with recorded evidence.
- Reason: A playable scene needs reviewable proof that its visible behavior works across later edits, for both people and agents.
- Impact: Add a dedicated verification phase; keep recorded artifacts separate from performance benchmarks and human visual verdicts.
  <!-- /tri:scope-change -->
  <!-- tri:scope-baseline state="unconfirmed" -->
  <!-- /tri:scope-baseline -->
  <!-- /tri:scope-history -->
