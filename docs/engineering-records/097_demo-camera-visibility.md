---
type: EngineeringRecord
title: "Occlusion-aware demo cameras"
description: "Dated decisions, findings and evidence for Occlusion-aware demo cameras."
timestamp: 2026-12-12T00:00:00Z
tags: [engineering-records]
record_id: er-097
scope_history_schema: 1
plans:
  - /docs/plans/097_demo-camera-visibility.md
performance: []
---

# Engineering Record 097: Occlusion-aware demo cameras

Plan: [PLAN-097](/docs/plans/097_demo-camera-visibility.md).

## 2026-12-12 — Starting

**Goal.** Let games measure blocked sight lines and choose stable alternative camera poses using DemoKit. Keep scenery and candidate selection under host control.

**Open decisions and assumptions.** See the current scoped review in [the plan](/docs/plans/097_demo-camera-visibility.md).

## History

**[decision]** Sample known landmarks against explicit scene blockers. Keep manual angles available and report actual visibility separately from the chosen destination.

### 2026-12-12 — Implementation and checks

**[action]** Added DemoSightLines and chooseDemoAngle to the public DemoKit entry, with opt-in Auto follow in Operation Moon Boop. The host excludes the human and invisible selection proxies. Three landmarks on the human are checked against nearby cats and props. Candidate views are profile, front and raised. At equal scores the director holds position. The rover consumer in Stop Motion UI uses the same entry.

**[verification]** Headless Angular tests using the ../demo-kit/core/*.spec.ts include passed 17/17. The Angular package build succeeded, and the shared triangular-demo build reported no errors. A Playwright probe at 1360×880 saw the six-cat profile score 1/3 and the selected front view score 3/3 while paused and at the petting lift. Manual care mode disabled Auto. Reduced-motion garden chose profile with all three points visible. Inspected artifacts/revamp/moon-auto-lift.png in stop-motion-ui. These are sampled geometry checks, with no graphics timing or human visual verdict.

**[finding]** The workspace-wide record validator continues to flag older plans 081, 087 and 088. No diagnostic concerned this new pair.

**[verification]** The updated tools/scene-tests/moon-boop-check.mjs passed all ten browser checks with no page errors, including tower occlusion, manual override and the clear garden profile. The companion rover passed the two-width playground suite, and a narrated paused recovery was exported in [Stop Motion UI ER 012](file:///D:/code/stop-motion-ui/docs/engineering-records/012_automatic-rover-camera.md). The full optional testing-entry suite and performance measurements were outside this check.

**[debrief]** Both scenes now switch to a clearer angle when selected obstacles hide a subject. [Listen (0:46)](file:///D:/code/stop-motion-ui/artifacts/speech/er-012-final.m4a) · [WAV](file:///D:/code/stop-motion-ui/artifacts/speech/er-012-debrief.wav)

<details><summary>Script</summary>

> As of December twelfth, twenty twenty six, the game camera can tell when scenery hides the subject. In the rover playground, choose Auto camera and start driving. Watch the camera rise before the scout reaches the rocks. You can also pause behind the outcrop and switch to automatic to bring the scout back into view. In Moon Boop, the tower of cats hid two of the three points we checked on the human. The camera found a front view where all three were clear. The main thing for you to judge is whether the move feels natural. Next, I would try a moving obstacle that crosses the camera briefly. One detail worth knowing is that games choose which objects can block the view. The camera checks a few points on each subject, so a clear result still leaves room for a small edge to be hidden.

</details>

## Surface camera walkthroughs

2026-12-20

**[decision]** Keep the shot in local coordinates and place it once per frame. The host supplies the projection's current ground normal and zero-yaw tangent. A recording needs no knowledge of the physical spin. A moving map cut can still change which terrain is visible at the edge.

**[action]** Cylinder follow, dock, ride, grove and sky views use the wrapped wall frame. Planet shape lab uses the cell planet ground frame. For a scripted Equal Earth glide open `/cell-planet-tsl?surfaceShot=1` and move the morph slider. The shot owns the camera for this page load. Omit the query for interactive orbit.

**[verification]** Focused DemoKit, cylindrical coast and planet shape lab specs and the library build passed. Recorded both morph directions on a driven boat and the cell planet. The recipe checks positive screen-up alignment and absolute screen-right dot normal below 0.000001 at each sample. It also checks the planet orbit target stays within 0.01 m of the base-surface anchor. This excludes height relief and does not measure pixel drift on individual terrain features.

**[verification]** Local only. Run `node node_modules/@daxur-studios/stop-motion-ui/bin/stop-motion-ui.mjs run tools/scene-tests/surface-camera.video.mjs --out artifacts/videos/surface-camera-cylinder --codec h264`. Repeat with `SURFACE_CAMERA=planet` and output folder `artifacts/videos/surface-camera-planet`. Set `CYLINDER_URL` to the demo host if using a separate checkout.

**[correction]** The first boat recording passed the roll check even though the page added 0.86 radians of pitch as the wall flattened. Follow and ride now keep their local tilt and distance. Dock and overview framing remain separate. The boat starts at 0.17 radians with the hull slightly below centre. The cylinder specs and a new recording passed. On the driven boat the projected local water horizon stayed within one pixel of 38.9% from the top at 1600 × 960 during both sweeps, including a 150° seam move on return. This checks the camera, not the shape of the distant shoreline.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
