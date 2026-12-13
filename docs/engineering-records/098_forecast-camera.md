---
type: EngineeringRecord
title: "Forecast camera visibility and composition"
description: "Dated decisions, findings and evidence for Forecast camera visibility and composition."
timestamp: 2026-12-12T00:00:00Z
tags: [engineering-records]
record_id: er-098
scope_history_schema: 1
plans:
  - /docs/plans/098_forecast-camera.md
performance: []
---

# Engineering Record 098: Forecast camera visibility and composition

Plan: [PLAN-098](/docs/plans/098_forecast-camera.md).

## 2026-12-12 — Starting

**Goal.** Let hosts rank camera forecasts by sustained visibility and composition while preserving the single-frame API.

**Assumption.** The host can evaluate known routes at regular simulation intervals. Camera choice remains advisory. Rendered visibility and picking stay independent.

## History

**2026-12-12 [finding]** A 0.8 aspect ratio exposed a spurious lift during a fast crossing. Combining the worst actor at each instant joined two short obstructions. Scoring each actor over time before combining their results fixed this. The host checks eleven samples spaced 200 ms apart and requires four consecutive affected samples for one subject. Composition favours separation and room ahead among equally visible alternatives.

**[verification]** All 23 ChromeHeadless DemoKit specs passed, including six forecast tests. A local sweep of 281 positions at each of six aspects (0.6 to 2.2) held side through fast traffic, then chose lift once with both sets of landmarks clear through the slower crossing. The static outcrop chose high. This checks simulated geometry.

**[verification]** Built triangular-engine locally with Angular and the playground against its public demo-kit entry. The queued headless playground check passed inbox and rover at 1152×800 and 360×800. It exercised fast occlusion, pause during lift, clear slow crossing through arrival, replay reset, manual override, blocked picking, restoration while paused and the earlier rock route. Inspected the desktop arrival and narrow recovery screenshots. The CLI doctor check passed with Chrome, FFmpeg, FFprobe and libx265. No new dependencies or releases.

**[finding]** The first recording stopped on a locator passed to moveTo. The recipe now measures the button centre and sends viewport pixels. The next recording showed the blue roof clipping the scout wheels despite five clear landmarks. Added three near tyre samples, shifted the traffic lane from 6.9 to 7.55 metres and increased the lift elevation. The additional landmarks exposed a narrow-view outcrop blind spot, so the high pose was also steepened. Repeated the geometry sweep at 120 ms intervals and confirmed high cleared the rocks across six aspects. Rebuilt and reran the complete playground checks at both widths successfully, including manual comparison and paused recovery from the blue truck. Inspected both recovery screenshots.

**[verification]** Final [narrated traffic take](file:///D:/code/stop-motion-ui/artifacts/videos/traffic/run-WtlJa1/demo.mp4) from the exclusive Chrome run using local Kokoro. 16 seconds, 797,847 bytes, 1152×720 HEVC/AAC, 390 source frames and 480 encoded frames. FFprobe and full FFmpeg decode succeeded. Reviewed the transcript, 40 frames across both crossings and the last shot. Both vehicles clear the blue roof. The blue truck is partly cropped at the bottom after the lift. Forecasting assumes known motion and sampled landmarks. No listening test, physical phone test, timing measurements or human visual acceptance. Stop Motion UI records validate. Triangular's older 081, 087 and 088 still report unrelated record errors.

**[debrief]** The camera holds for quick passes and lifts for slower traffic. [Listen (0:47)](file:///D:/code/stop-motion-ui/artifacts/speech/er-013-final.m4a) · [WAV](file:///D:/code/stop-motion-ui/artifacts/speech/er-013-debrief.wav)

<details><summary>Script</summary>

> As of December twelfth, twenty twenty six, the rover demo shows how a camera can decide when to move. A yellow truck briefly crosses in front of the scout. The camera holds the side view. A slower blue truck follows, and this time the camera lifts before the truck gets in the way. The game compares the available views for vehicle size, separation, and space ahead. The main thing for you to judge is whether the brief disappearance feels natural and the lift comes at the right moment. Next, I would try this in a game where characters can change direction unexpectedly. One detail worth knowing is that we check each vehicle separately. In an early test, the same truck passed both vehicles quickly and the camera treated that as one long obstruction. Keeping the two predictions separate fixed that.

</details>

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
