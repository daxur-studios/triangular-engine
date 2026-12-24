---
type: EngineeringRecord
title: "Presence"
description: "Dated decisions, findings and evidence for Presence."
timestamp: 2026-12-24T00:00:00Z
tags: [engineering-records]
record_id: er-106
scope_history_schema: 1
plans:
  - /docs/plans/106_presence.md
performance: []
---

# Engineering Record 106: Presence

Plan: [PLAN-106](/docs/plans/106_presence.md).

## 2026-12-24 — Starting

**Goal.** Move cursors, signals and following out of a consumer app, where the owner had accepted how they look and feel, so other games can use them.

**Decisions.**

- Two entries, split like `worldgen` and `worldgen/render`, because AI partners and tests need the first without a page.
- What someone holds is a type parameter. The consumer app's version named a building.
- Points use a full turn, not a turn about Y, so a cursor stays on a ship or a planet.
- `CursorHand` plans in flat distances and an `IHandSurface` places them. Flat ground gives the same movement as before.
- Following is a directive on `<orbitControls>`. Around a planet the camera keeps its height, because a straight path went through the ground.
- The overlays sit next to `<scene>`. A scene shows no page elements placed inside it.
- The two-player link moved unchanged except that the game names its channel. It stays two-player until **rooms**.

**Known gaps.** Touch does not end following. A hand's path bends more the farther it works from its surface anchor.

## History

Append dated findings, decisions, scope changes and verification. Do not erase earlier outcomes when a plan is superseded.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
