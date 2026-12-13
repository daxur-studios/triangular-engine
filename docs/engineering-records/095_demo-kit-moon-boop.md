---
type: EngineeringRecord
title: "DemoKit camera moves and tracking in Moon Boop"
description: "Dated decisions, findings and evidence for DemoKit camera moves and tracking in Moon Boop."
timestamp: 2026-12-12T00:00:00Z
tags: [engineering-records]
record_id: er-095
scope_history_schema: 1
plans:
  - /docs/plans/095_demo-kit-moon-boop.md
performance: []
---

# Engineering Record 095: DemoKit camera moves and tracking in Moon Boop

Plan: [PLAN-095](/docs/plans/095_demo-kit-moon-boop.md).

## 2026-12-12 — Starting

**Goal.** Track a moving character with a readable tag and smooth, interruptible camera changes in Operation Moon Boop. Publish reusable projection and camera math under demo-kit. Preserve game rules, orbit controls and percentage-based targets.

**Open decisions and assumptions.** See the current scoped review in [the plan](/docs/plans/095_demo-kit-moon-boop.md).

The two hosts use different target spaces. Share camera interpolation and projection, keeping labels, timing, controls and game rules with the host.

## History

### 2026-12-12 — Integration and checks

Moon Boop had a sixth-frame follow update and an unlabelled focus outline. Moved shot interpolation and projected bounds to the public DemoKit entry. Scene composition, orbit input and the portal label stay in the game. The development API exposes shot state. Pause and reduced motion use wall time and immediate changes respectively. No testing artifact contract changed.

Ran 21 Moon Boop model checks via Node with type stripping. All passed. The first Angular include pattern found zero specs. With `ng test triangular-engine --include "../demo-kit/core/*.spec.ts" --watch=false --browsers=ChromeHeadless`, two tests caught reversed Y extrema that hid every target. Corrected these and all 12 passed. Karma reported forced Chrome cleanup after success. Rebuilt the engine using `ng build triangular-engine` and verified that the entry guide shipped. The running app required a fresh rebuild before the fixed projections appeared. A headless game check exercised interruption while paused, the lifted character, Cat 4 and reduced motion. Sampled frames revealed a tag overlapping the tower, prompting the closer side angle and tag adjustment.

The workspace record check has unrelated errors on plans 081, 087 and 088. No edits to those plans.

### 2026-12-12 — Narrated capture

Ran the app-owned `moon-boop-camera.video.mjs` recipe with the local 0.4.0-dev.0 recorder and four Kokoro clips. It selected the collector with a paced canvas click, followed the lift and switched focus after a verified human care event. All six cats remained stacked. The development host reported a clean build. The 17.267 s MP4 contains HEVC and AAC, 1360 × 880, 815,954 bytes. FFmpeg decoded both streams without errors. Inspected the contact sheet, the final framing and 16 samples through the lift and handoff. No listening check, device acceptance, occlusion guarantee or performance claim.

**[debrief]** Shared camera and projection tools applied to Moon Boop. [Listen (0:50)](file:///D:/code/triangular-workspace/artifacts/speech/er-095-debrief.m4a) · [wav](file:///D:/code/triangular-workspace/artifacts/speech/er-095-debrief.wav)

<details><summary>Script</summary>

> As of December twelfth, twenty twenty six, this is the camera and tracking update for Operation Moon Boop. We took two things that worked in the rover demo and moved them into Triangular. Games can now glide between camera angles and draw a tight green frame around a moving character. The game still chooses who to follow and where to put the camera. The new walkthrough asks the agent to click the human on the actual canvas, follow the ride up the lift, and move the name tag to cat four when the head pat lands. The camera can also change direction halfway through a move, and players who prefer reduced motion can switch views instantly. The thing to judge is whether your eye follows that handoff comfortably. The next step would be to try a scene where scenery gets in the way. A box can tell you that someone is in frame, but it cannot tell you whether a wall hides them.

</details>

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
