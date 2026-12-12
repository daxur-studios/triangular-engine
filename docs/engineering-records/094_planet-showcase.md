---
type: EngineeringRecord
title: "Planet Showcase"
description: "Dated decisions, findings and evidence for Planet Showcase."
timestamp: 2026-12-11T00:00:00Z
tags: [engineering-records]
record_id: er-094
scope_history_schema: 1
plans:
  - /docs/plans/094_planet-showcase.md
performance: []
---

# Engineering Record 094: Planet Showcase

Plan: [PLAN-094](/docs/plans/094_planet-showcase.md).

## 2026-12-11 — Starting

**Goal.** Make one inhabited Voronoi planet convincing at multiple scales.

**Open decisions and assumptions.** See the current scoped review in [the plan](/docs/plans/094_planet-showcase.md).

**Checks.** Record commands and observable outcomes. Keep functional, performance and human visual evidence distinct.

## History

### 2026-12-11

- **[decision]** Build one continuous globe-to-shore scene. Use earlier experiments as optional references. Start a fresh settlement layout when geography is convincing.
- **[finding]** The [Planet Scene page](../../projects/demo-app/src/app/pages/planet-scene/planet-scene-page.component.ts) provides the first comparison. The [river graph](../../projects/triangular-engine/worldgen/core/rivers.ts) gives drainage and width information. Neither establishes combined visual quality or cost.
- **[question]** Can a fresh water material improve the bay from regional altitude and the moving shoreline up close within the combined frame budget? No implementation or timings yet.

- **[verification]** Records check reported no issues for 094. Existing errors in 081, 087 and 088 keep the workspace check red.

- **[implementation]** [Caldera Bay](../../projects/demo-app/src/app/pages/planet-showcase/planet-showcase.component.ts) at /planet-showcase uses seed 3 and four fixed poses. The +Z face receives an authored stamp after the worker bake. The surface layer recolours that region by elevation. The two arms are sea-level channels. Ownership, drainage, terrain picking and simulation have not been reconciled with the stamp.
- **[verification]** Daxur build passed. Headless Chrome WebGPU followed the catalogue route check with four pose checks and Off, Existing and Fresh switches. Local captures in artifacts/094. Fresh distinguishes the shelf and island. Existing uses the sphere wave rig with its unrelated island effects disabled. The fresh flat surface changes geometry cost too. Keep both for review. The distant right edge shows a polygon seam and the upper channel cuts sharply into the cone.
- **[measurement]** Exclusive headless Chrome WebGPU, NVIDIA Ampere, 1920 × 1080, DPR 1, fixed Bay, 1.5 s settle then 180 animation frame intervals per mode, repeated three times. Median 6.1 ms throughout. P95 in ms Off 6.1/6.1/6.1, Existing 6.2/6.2/6.1, Fresh 6.1/6.2/6.1. Refresh-limited. No GPU delta, transition or combined performance claim.

### 2026-12-11 · Tidal valley and crater

- Added an 18-second Descend route through Globe, Bay, Mouth and Shore, plus Fork and Crater inspection views. The first fork view exposed a cross-valley discontinuity where a second infinite channel switched on. Both channels now use distances to finite segments with a common junction.
- Sampled the authored height function at 100 m intervals. At y = 60 km there are two wet spans, about 2.6 and 2.8 km across. At y = 15 km the single span is 7.7 km. At y = 64 km the crater floor at x = -53 km is 6203 m high, versus 12654 and 12141 m on the rim 7 km either side.
- This is a visual tidal inlet. It still needs drainage-driven paths, shared cell ownership and validation of baked detail at low altitude. The angular edge beyond the bay remains open.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
