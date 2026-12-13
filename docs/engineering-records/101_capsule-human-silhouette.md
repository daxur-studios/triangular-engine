---
type: EngineeringRecord
title: "Capsule human silhouette study"
description: "Dated decisions, findings and evidence for Capsule human silhouette study."
timestamp: 2026-12-13T00:00:00Z
tags: [engineering-records]
record_id: er-101
scope_history_schema: 1
plans:
  - /docs/plans/101_capsule-human-silhouette.md
performance: []
---

# Engineering Record 101: Capsule human silhouette study

Plan: [PLAN-101](/docs/plans/101_capsule-human-silhouette.md).

## 2026-12-13 — Starting

**Goal.** Isolate the effect of the jaw and neck on the capsule silhouette.

**Open decisions and assumptions.** Use the same relaxed stance on both sides. Keep the hairstyle, costume and facial landmarks fixed so that the comparison has one variable.

**Checks.** Check the lofts before meshing, then inspect the offline comparison.

## History

**[decision]** Use a fresh procedural assembly for this experiment. The earlier capsule and concept fitting work remains available. Profile preference is open.

## 2026-12-13 — Profile comparison

**[evidence]** The offline [study](/projects/brep-poc/studies/capsule-human/README.md) compares matched pairs at the same angle. The local viewer is `artifacts/capsule-human/humans.html`. The left jaw continues nearly straight down. The other pulls in under the smile, leaving the rim visible around a short neck. The latter is the initial recommendation for future head turns. Motion and helmet clearance remain untested.

**[verification]** The build checked four single-face solids and matched mesh coverage to their bounds. All three geometry tests passed for face alignment, smile contact, foot contact and matching landmarks. Strict TypeScript and the library build passed. The workspace records check still flags separate plans 081, 087 and 088.

**[visual review]** The first side and back views exposed sharp corners on the pack band and a plain patch across the back of the orange hair. Rounded the band to follow the pack, swept the hair towards each tie and separated the boots.

## 2026-12-13 — Face details

**[request]** The nose looks more shaded than the tiny bump in the turnaround. Simplify the ears and blend the nose into each head while keeping both neck options available.

**[decision]** Refine just the nose region of each tessellated head, reusing edge midpoints and preserving the original loft elsewhere. A 2.3 mm rise with a longer bridge fades into the cheeks. The eye shadows use the unmodified surface normals because the first render shaded the bridge so heavily that the nose looked concave. Each ear is now a single shallow cup in the skin material. The underlying CAD solids are unchanged.

**[verification]** All five geometry tests passed, including samples across both noses and checks that the ears sit partly inside the head. Strict TypeScript and the library build passed.

**[visual review]** The final headless capture passed. Front and three-quarter views show a soft highlight above the nose tip and slight shade below. The side views show a single small ear partly covered by the dark locks and more exposed below the pigtails. The eyes conceal the nose in exact profile.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
