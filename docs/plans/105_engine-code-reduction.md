---
type: Plan
title: "Engine code reduction"
description: "Implementation goals and acceptance criteria."
timestamp: 2026-12-16T00:00:00Z
tags: [engineering-records]
record: /docs/engineering-records/105_engine-code-reduction.md
map_schema: 1
document_id: plan-105
initiative_id: "engine-code-reduction"
performance: []
---

# Plan 105: Engine code reduction

Status: **in progress**. Evidence and decisions: [ER 105](/docs/engineering-records/105_engine-code-reduction.md).

<!-- tri:scope -->

## Intended outcome

One current implementation per feature, one example page per topic, and guides that name only current code. Superseded code
is deleted, not kept behind a flag; git history keeps it. Each removed feature gets a recorded reason and replacement.

Constraints:

- "Imported somewhere" is not proof that code is current. A frozen game, an old lab or a leftover setting does not count.
- Consumer apps move off a feature before the engine drops it. No compatibility shims are kept for outside users.
- Every deletion batch needs the owner's yes. Agents commit nothing.
- Other sessions edit the route table, demo index and planet pages; change only the lines a removal needs.

Out of scope: new features (including Angular components for ribcage, which need their own plan), rewriting current code, and tooling under `tools/` that other records still use.

## Phases and acceptance

Line counts include specs and are approximate.

- **unused** — About 26k lines. Remove code no app and no current page needs: puff `clouds` and `cloud-puffs-lab`, `cloud-ground-shadows-spike`, the uncompiled Takram tree and its stub page, `rapier`, `procedural/cities` and `cities-lab`, `character-lab`, `destruction-poc`, Jolt wheeled vehicle, leg and fountain, CSM and `csm-lab`, `tsl-webgpu-spike`, `gpu-morph-lod-spike`, the five early water pages, the `curved-space-cat` study, and unused core files. Acceptance: library and demo builds pass, unit tests match the baseline, and no route, card, guide or package dependency names a removed item.
- **cdlod** — About 13k lines. Remove both CDLOD copies, v3 and `cdlod-planet-lab`, after `animals-terrain-world-lab` and the main consumer app stop using them. Acceptance: no CDLOD symbol in engine or consumer source; the consumer app builds against a fresh package; ER 019 and ER 028 carry the reason and replacement.
- **merge-pages** — About 21k lines. Replace each duplicate page group with its survivor (table in ER 105), and remove the older `life`, `navigation` and articulated-character code with their pages. Acceptance: each survivor shows what the removed pages uniquely showed; salvage notes are recorded first.
- **parked-experiments** — About 25k lines. Settle the planet shape lab with `gpu-data-flow`, the 2.5D map, globe and clipmap group, and `cell-planet-tsl`. Acceptance: an owner decision per item, then the same checks as **unused**.
- **after-migration** — About 33k lines. Remove old GLSL water, the WebGL post-processing path, sky box and ocean, the WebGL cell-planet morph and streaming views, the first capsule character and the two large planet spikes, each once its remaining user has moved. Acceptance: named users migrated, and rendering changes checked by eye.
- **jolt** — About 9k lines. Retire `jolt`, `water/jolt` and the Jolt-only labs (`jolt-perf`, `soft-body-lab`, `water-buoyancy-poc`) in favour of the ribcage library, and move or drop the Jolt parts of the other labs. Starts only after the main consumer app makes ribcage its default and no longer imports Jolt. Until then: no new Jolt features or pages, fixes only. Acceptance: no Jolt import in engine, demo or consumer source, the `jolt-physics` dependency is gone, and each surviving physics page runs on ribcage or is removed with a reason.
- **records** — Correct the plan index, replace links to the removed runbook folder, add superseded notes to unpaired records, archive finished pairs. Acceptance: `triangular docs records check` passes and no guide recommends removed code.

Guide changes for a removed feature belong to the phase that removes it, not to **records**.

<!-- /tri:scope -->

## Current phase status

| Phase    | State   |
| -------- | ------- |
| unused | in_progress |
| cdlod | in_progress |
| merge-pages | planned |
| parked-experiments | planned |
| after-migration | planned |
| jolt | completed |
| records | planned |

**unused**: Takram, cities, `character-lab`, `destruction-poc` and Rapier are removed; the rest awaits approval. **cdlod**: removed from
the engine and demo; one consumer app still has to drop it. **jolt**: removed on 2026-12-26 (owner approved); the engine, demo
app, package metadata and active guides carry no Jolt or Rapier entry point or dependency. The owner also removed the
`trail-lab`, `vehicle-trail-lab` and `triangular-engine/trail` entry point; no replacement is provided.

<!-- tri:review version="1" scope-hash="0c11f6697192cf1ff45efdea2a43f67b532f350c92a10471b018637990eb15a0" reviewed="2026-12-16" reviewer="agent" -->
<!-- tri:item id="Q1" kind="intent" applies-to="unused" blocks="unused" state="open" -->

- [ ] May the rest of the **unused** batch be deleted?
  - Progress: on 2026-12-16 the owner approved Takram, cities, `character-lab` and `destruction-poc`, which are done.
    On 2026-12-26 the owner also approved removing Rapier and Jolt; Rapier is done and the **jolt** phase is complete. The
    rest of the **unused** batch still awaits approval.
  - Why it matters: it is the first deletion and drops the Rapier dependency.
  - Next action: the owner decides.
    <!-- /tri:item -->
<!-- tri:item id="Q2" kind="intent" applies-to="cdlod" blocks="cdlod" state="open" -->

- [ ] Does the main consumer app delete its frozen old game now, or first drop only the CDLOD branch inside it?
  - Why it matters: the old game is the main remaining CDLOD user and has features not yet ported to the current game.
  - Note: the engine side was removed on 2026-12-16, so that app cannot update its engine package until this is done.
  - Next action: the owner decides; dropping only the branch is untested.
    <!-- /tri:item -->
<!-- tri:item id="Q3" kind="intent" applies-to="parked-experiments" blocks="parked-experiments" state="open" -->

- [ ] Are the planet shape lab and the 2.5D map finished experiments?
  - Why it matters: they hold about 23k lines, and ER 059 may still reuse the shape-edit list and collider blocks.
  - Next action: the owner decides per item.
    <!-- /tri:item -->
    <!-- /tri:review -->

## Delivery progress

Record dated milestones, evidence and material changes in the linked Engineering Record.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.
