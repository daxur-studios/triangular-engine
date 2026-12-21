---
type: Plan
title: "Occlusion-aware demo cameras"
description: "Let games measure blocked sight lines and choose stable alternative camera poses using DemoKit. Keep scenery and candidate selection under host control."
timestamp: 2026-12-12T00:00:00Z
tags: [engineering-records]
record: /docs/engineering-records/097_demo-camera-visibility.md
map_schema: 1
document_id: plan-097
initiative_id: "demo-camera-visibility"
performance: []
---

# Plan 097: Occlusion-aware demo cameras

Status: **done**. Evidence and decisions: [ER 097](/docs/engineering-records/097_demo-camera-visibility.md).

<!-- tri:scope -->

## Intended outcome

Let games measure blocked sight lines and choose stable alternative camera poses using DemoKit. Keep scenery and candidate selection under host control.

## Phases and acceptance

- **visibility** — Add and verify the camera behavior. Acceptance: Test partial and complete obstruction, hidden objects, depth, stable choices and no clear alternative. Build the public entry and check a game with the new helpers.

## Relationships

- related-to: [Plan 095](/docs/plans/095_demo-kit-moon-boop.md)
<!-- /tri:scope -->

## Current phase status

| Phase    | State   |
| -------- | ------- |
| visibility | done |

<!-- tri:review version="1" scope-hash="0ab98af247f77d423be130f77a75cfc67e3d4937a0269926e728aaa4087c92b4" reviewed="2026-12-12" reviewer="agent" -->
<!-- /tri:review -->

## Delivery progress

Boat follow correction — The cylinder walkthrough now checks the screen height of the local horizon during both morph directions and a moving seam.

2026-12-20 — Extended follow, framing and director helpers to use displayed ground frames. Exercise the cylinder and cell planet with the [surface camera walkthroughs](/docs/engineering-records/097_demo-camera-visibility.md#surface-camera-walkthroughs).

2026-12-12 — DemoKit built and passed 17 specs. Moon Boop and the external rover verified sight lines and angle selection in the browser.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.
