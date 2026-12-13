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

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
