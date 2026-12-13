---
type: EngineeringRecord
title: "Preferred cinematic follow camera"
description: "Dated decisions, findings and evidence for Preferred cinematic follow camera."
timestamp: 2026-12-13T00:00:00Z
tags: [engineering-records]
record_id: er-100
scope_history_schema: 1
plans:
  - /docs/plans/100_preferred-camera.md
performance: []
---

# Engineering Record 100: Preferred cinematic follow camera

Plan: [PLAN-100](/docs/plans/100_preferred-camera.md).

## 2026-12-13 — Starting

**Goal.** Keep a preferred shot through brief cover, try small changes before climbing, then return when clear. Pilot the reusable controller in Moon Boop. Preserve manual control and the separate predictive shot API.

**Assumptions.** A sustained visibility problem can justify changing a shot. A high angle should be the last clear candidate. Agent-authored views are ordered by composition.

**Checks.** Engine specs and the headless Moon Boop route cover the timing and visible outcomes. Human acceptance and performance measurement are separate.

## History

2026-12-13 — The live page previously preferred a raised angle after 450 ms and kept it indefinitely. Use simulation time and a one-second tolerance even for brief total cover, with immediate evaluation on initial framing. Keep the host responsible for manual controls, landmarks and applying camera motion.

**[decision]** Export DemoFollowCamera from triangular-engine/demo-kit. Use caller-supplied world-space landmarks and ordered yaw, elevation and distance presets. Moon Boop starts at 20 degrees elevation, turns 20 degrees to either side, then tries a 29-degree lift, a front view and a 45-degree fallback. After framing, wait one simulation second through even full loss. Apply a three-second minimum between changes. A clearer fallback can replace a blocked shot. Allow a return to any earlier view after two continuous clear seconds, so the camera can come down even if the preferred angle remains blocked. Pause freezes the timers. The host retains its 1.2-second glide, skips decisions during moves, cuts on sustained full loss and honours reduced motion. The rover uses a separate multi-subject predictive algorithm and remains unchanged.

**[verification]** Headless Angular tests for triangular-engine with --include '../demo-kit/core/*.spec.ts' passed 30/30. This includes seven new cases for total and partial cover, timing, fallback ordering, return control, resets, input errors and capped geometry. The shared Angular host rebuilt successfully. Live 1360 by 880 Chrome probes held the profile through two garden trips, with multiple short dips to two of three landmarks visible. During departure the initial left view was clear while the profile saw one of three landmarks. The profile cleared at 7.05 seconds and the return began at 9.05 seconds. Some leaves passed across the legs during the glide. Earlier probes were interrupted by live reloads. After the host settled, node tools/scene-tests/moon-boop-check.mjs passed all 12 checks at 1440 by 960, including both trips and the five-cat tower fallback and return. The optional shared full suite was not run.

**[visual correction]** The first recording showed the tower overlapping the face despite three clear centre rays. Added landmarks 24 cm to either side of the head along each camera's horizontal screen axis. Added a wider 40-degree yaw option at the same height. The five-point version exposed two timing issues. An earlier fallback could win a fraction of a second before the preferred view, and immediate playback could spend the initial clearance window waiting for the three-second minimum. The controller now waits for the first clear candidate's return timer. Initial framing does not use the cooldown between automatic changes.

**[final checks]** The updated headless demo-kit specs passed 32/32, including regression coverage for both timing issues. Karma warned about Chrome teardown after all assertions passed and exited successfully. The shared host compiled the development build. The same 12 headless Moon Boop checks passed with five landmarks. They require a same-height turn at the tower, followed by a direct return after two clear seconds even when the collector starts immediately. Two trips through the garden held profile throughout.

**[recording]** Stop Motion UI doctor passed. Ran the Moon Boop live video recipe from the local Stop Motion UI CLI with Kokoro. The [final MP4](file:///D:/code/stop-motion-ui/artifacts/videos/preferred-camera/run-xBSMfA/demo.mp4) is 13.9 seconds, 874157 bytes, 1360 by 880, HEVC with AAC. FFprobe and a full FFmpeg decode passed. Inspected the transcript and 28 sampled frames. The tower still crosses the collector briefly on departure, leaves cross the lower body, and the shot stays low. Sampling cannot guarantee unobstructed pixels. No phone playback, listening review, timing benchmark or human visual acceptance.

**[build]** The final ng build triangular-engine succeeded locally. No publication. Workspace record validation still reports unrelated errors in Plans 081, 087 and 088.

**[debrief]** Sideways recovery and a stable return to the collector. [Listen (0:54)](file:///D:/code/triangular-workspace/artifacts/speech/er-100-follow.m4a) · [wav](file:///D:/code/triangular-workspace/artifacts/speech/er-100-follow.wav)

<details><summary>Script</summary>

> As of December thirteenth, twenty twenty six, this is a quick update on the preferred camera in Moon Boop. The camera used to climb above the garden and stay there. Now it waits a full second before reacting to cover. A short pass behind the leaves no longer changes the shot. At the cat tower, the camera found a clear view by turning sideways at the same height. The first take still had a cat covering part of the face. The camera now checks both sides of the head as well as the centre. After two clear seconds it moved back to the original profile. The bit for you to judge is how that return feels as the collector approaches the garden. I would next try the same preference on the rover, which has to keep two vehicles in view and can predict traffic. One detail worth knowing is that even complete cover gets a second of grace. An agent can shorten that delay for a close up where every moment matters.

</details>

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
