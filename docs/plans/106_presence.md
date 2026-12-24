---
type: Plan
title: "Presence"
description: "Shared live cursors, signals and following for people and AI partners in any game."
timestamp: 2026-12-24T00:00:00Z
tags: [engineering-records]
record: /docs/engineering-records/106_presence.md
map_schema: 1
document_id: plan-106
initiative_id: "presence"
performance: []
---

# Plan 106: Presence

Status: **in progress**. Evidence and decisions: [ER 106](/docs/engineering-records/106_presence.md).

<!-- tri:scope -->

## Intended outcome

Several games can show the other people in their world, human or AI, with the same live cursors, quick signals and click-to-follow. A game imports `triangular-engine/presence` and `triangular-engine/presence/render`, and supplies its people, where things are, its signals and its rules.

Constraints:

- The first entry has no Angular or Three.js, so it can run in tests, workers or on a server.
- The engine depends on no online service.
- Presence only shows what people do. The game checks every change to its world.

Out of scope: rooms, sign-in, AI keys and budgets (a separate optional package), physics synchronisation, and movement of large numbers of units.

## Phases and acceptance

- **entries** — Generalise the pieces proven in a consumer app: any orientation for moving things, round planets, any world size, and a signal set per game. Acceptance: specs and the library build pass, a round-planet demo shows cursors, signals and following, and the consumer app's pages work from the entries with their own copies deleted.
- **second-game** — Use the entries in a second, different game. Acceptance: it needs no copy of the shared code, and every change it forces on the interface is recorded in ER 106.
- **chat** — Messages between people and AI partners. Acceptance: a person and a coded partner hold a short exchange tied to something in the world.
- **rooms** — More than two people connected through a replaceable transport. Starts after the owner agrees the backend. Acceptance: three windows share one world, and leaving and rejoining works.

## Relationships

<!-- Add only links that have a defined relation; omit this placeholder line when there are none. -->
<!-- /tri:scope -->

## Current phase status

| Phase    | State   |
| -------- | ------- |
| entries | in_progress |
| second-game | planned |
| chat | planned |
| rooms | planned |

<!-- tri:review version="1" scope-hash="8ac6bcf904a1ab72ab917cf8fe9e2de92e54398e7894be94b6ece7e8005ff25e" reviewed="2026-12-24" reviewer="agent" -->
<!-- tri:item id="Q1" kind="intent" applies-to="rooms" blocks="rooms" state="open" -->

- [ ] Which service, if any, connects players on different computers?
  - Why it matters: it decides sign-in, cost, hosting and where AI keys live.
  - Next action: the owner states their preferences before any online work starts.
    <!-- /tri:item -->
    <!-- /tri:review -->

## Delivery progress

Record dated milestones, evidence and material changes in the linked Engineering Record.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.
