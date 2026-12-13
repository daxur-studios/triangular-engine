---
type: Plan
title: "Forecast camera visibility and composition"
description: "Let hosts rank camera forecasts by sustained visibility and composition while preserving the single-frame API."
timestamp: 2026-12-12T00:00:00Z
tags: [engineering-records]
record: /docs/engineering-records/098_forecast-camera.md
map_schema: 1
document_id: plan-098
initiative_id: "forecast-camera"
performance: []
---

# Plan 098: Forecast camera visibility and composition

Status: **done**. Evidence and decisions: [ER 098](/docs/engineering-records/098_forecast-camera.md).

<!-- tri:scope -->

## Intended outcome

Let hosts rank camera forecasts by sustained visibility and composition while preserving the single-frame API.

## Phases and acceptance

- **forecast** — Implement and test. Acceptance: Verify short and sustained obstructions, framing preferences, ties and blocked views in specs, build the public entry and exercise it from the rover.

## Relationships

- related-to: [Plan 097](/docs/plans/097_demo-camera-visibility.md)
<!-- /tri:scope -->

## Current phase status

| Phase    | State   |
| -------- | ------- |
| forecast | done |

<!-- tri:review version="1" scope-hash="9bd5b045ad2380e73e5f1e9cc3664ddf47c2d0148f1a94f0a6aed47fe3cce6f3" reviewed="2026-12-12" reviewer="agent" -->
<!-- /tri:review -->

## Delivery progress

2026-12-12 — Complete. The local engine and playground builds, forecast tests, both browser layouts and a narrated traffic take passed. See the paired record for the wheel visibility correction and review limits.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.
