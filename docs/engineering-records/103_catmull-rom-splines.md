---
type: EngineeringRecord
title: "Centripetal Catmull-Rom splines"
description: "Dated decisions, findings and evidence for Centripetal Catmull-Rom splines."
timestamp: 2026-12-13T00:00:00Z
tags: [engineering-records]
record_id: er-103
scope_history_schema: 1
plans:
  - /docs/plans/103_catmull-rom-splines.md
performance: []
---

# Engineering Record 103: Centripetal Catmull-Rom splines

Plan: [PLAN-103](/docs/plans/103_catmull-rom-splines.md).

## 2026-12-13 — Starting

**Goal.** Evaluate hand-drawn paths through unevenly spaced knots using the existing public spline interface.

**Open decisions and assumptions.** See the current scoped review in [the plan](/docs/plans/103_catmull-rom-splines.md).

**Checks.** The public length query throws the Phase 0B placeholder on a valid three-point path.

## History

2026-12-13. Implement the interpolation portion of [ER 008](008_spline_sublibrary.md) Phase 0B through equivalent cubic Bézier controls. Reuse arc length, tangent fallback and nearest-point queries. A midpoint alone can miss a symmetric S bend, so also check the quarter points on cubic spans.

2026-12-13. The package built with `npm run build:triangular-engine`. The queued `ng test triangular-engine --watch=false --browsers=ChromeHeadless --include="../spline/**/*.spec.ts"` run passed all 73 spline tests. Checked unequal spacing against an analytic tangent, two-point interpolation, tension, open end tangents, the closed seam and a symmetric inflection. A consumer used the packaged entry point to draw a curved route and a straight branch. No performance measurement or surface adapter in this phase.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
