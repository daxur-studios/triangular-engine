---
type: Plan
title: "Centripetal Catmull-Rom splines"
description: "Sample smooth curves through unevenly spaced points."
timestamp: 2026-12-13T00:00:00Z
tags: [engineering-records]
record: /docs/engineering-records/103_catmull-rom-splines.md
map_schema: 1
document_id: plan-103
initiative_id: "catmull-rom-splines"
performance: []
---

# Plan 103: Centripetal Catmull-Rom splines

Status: **done**. Evidence and decisions: [ER 103](/docs/engineering-records/103_catmull-rom-splines.md).

<!-- tri:scope -->

## Intended outcome

Sample a freehand stroke through the existing spline entry point. Follow the centripetal spacing and reflected endpoints in [ER 008](../engineering-records/008_spline_sublibrary.md). Surface binding, rendering and frame transport are separate work.

## Phases and acceptance

- **interpolation** — Interpolate open and closed curves. Acceptance: verify knot positions, endpoint and seam tangents, tension and distance sampling across inflections in the spline suite and build the package.

<!-- /tri:scope -->

## Current phase status

| Phase    | State   |
| -------- | ------- |
| interpolation | done |

<!-- tri:review version="1" scope-hash="c2d3c89c2cdb20cab63113e8e554ddf49be668303648d074187a960b9c542c1e" reviewed="2026-12-13" reviewer="agent" -->
<!-- /tri:review -->

## Delivery progress

2026-12-13. Shipped in the local library build. All 73 spline specs passed in Chrome Headless.
