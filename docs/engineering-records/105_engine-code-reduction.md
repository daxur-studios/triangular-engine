---
type: EngineeringRecord
title: "Engine code reduction"
description: "Dated decisions, findings and evidence for Engine code reduction."
timestamp: 2026-12-16T00:00:00Z
tags: [engineering-records]
record_id: er-105
scope_history_schema: 1
plans:
  - /docs/plans/105_engine-code-reduction.md
performance: []
---

# Engineering Record 105: Engine code reduction

Plan: [PLAN-105](/docs/plans/105_engine-code-reduction.md).

## 2026-12-16 — Starting

**Goal.** Cut superseded code and duplicate example pages, based on where each consumer app is heading.

**Method.** Six read-only audits plus an import graph split by consumer route, so a frozen game does not make old code look
current. The first pass got this wrong: it called CDLOD live because a default setting and a frozen game import it. The owner
corrected that. Templates are not part of the import graph, so components were also searched by selector.

**Size.** About 385k lines of engine and demo app, specs included. Of about 166k non-spec engine lines, the current main
consumer game reaches 64k, other apps 17k and its menus 1k. The other 84k are held by its frozen old game (17k), its old
example pages (5k), our own demo pages (45k) or nothing traced (17k). Part of that is new work without a consumer yet, so it
is not all removable.

### Old and current approaches

| Topic | Current | Superseded | Reason |
| --- | --- | --- | --- |
| Planet terrain | `lod-surface` + `planet-material` (ER 059) | CDLOD in `terrain` and `celestial`, v3 | Not good enough; ER 022 calls it painful and unfinished |
| Planet map and globe | `<planet>` morph | clipmap 2.5D map, fixed globe, WebGL morph views | Replaced; two consumer apps still use the WebGL morph views |
| Planet shape | `lod-surface` | shape lab, `gpu-data-flow` (ER 055) | Stalled; ER 059 chosen |
| Clouds | `cloud-volumes` (ER 051) | puff `clouds` (ER 023, 025) | Replaced |
| Water | `water-lod-spike` core (ER 080), to be promoted | GLSL `water` | WebGL only |
| Animals | `animals` (ER 011) | `life` (ER 009) | ER 011 rules out reuse |
| Navigation | `crowd-navigation` (ER 086) | `navigation` (ER 012) | Replaced |
| Characters | Hooman capsule and capsule cats (ER 074) | articulated builders (ER 027); first capsule actor later | ER 027: not a satisfactory game character |
| Physics | `jolt` | `rapier` | No user |
| Shadows | none on WebGPU yet (Plan 056 names a replacement) | CSM | Does nothing on WebGPU; no app uses it |

`terrain/core`, the plane, cylinder and sphere domains, `terrainSurface` and `worldgen/core` are still needed. They do not go
with CDLOD.

### Example pages: one survivor per group

| Group | Survivor | Goes |
| --- | --- | --- |
| Current planet | `planet-showcase`, with `lod-surface-lab` for tests | `cdlod-planet-lab`, `atmosphere-planet`; `planet-scene` later if it adds nothing |
| Cell planet views | `cell-planet-morph-streaming` and `cell-planet-morph-spike` until apps migrate | `-streaming-lib`, `-25d-map`, `-globe`, `-map`, `-tsl`, `tsl-webgpu-spike` |
| World generation | `cell-planet-lab`, `planet-archetypes-lab` | `geological-features`, `cell-subdivision-lod-lab` (merge) |
| Flat and curved terrain | `terrain-lab` | `terrain-chunk-optimizer-lab`, `terrain-chunk-streaming-lab`, `planet-terrain-sphere-lab` |
| Water | `water` until new water is promoted | sphere, cylinder, material and LOD POCs, `water-surface-spike` |
| Clouds | `cloud-volumes-lab` | `cloud-puffs-lab`, `cloud-ground-shadows-spike`, `deprecated-takram` |
| Animals | `animals-terrain-world-lab` on current terrain | `animals-lab`, `animals-worlds-lab`, `animals-fish-worlds-lab`, `animals-herd-worlds-lab` |
| Plants | `scatter-lab`, one flora lab | `meadow-lab`, two of the three flora labs |
| Trails | one trail lab | `trail-lab` or `vehicle-trail-lab` |
| Characters | `character-studio` | `character-lab`, `characters-lab`, `bob-hair-lock-spike` |
| Navigation | `crowd-navigation-grid` | `navigation-lab` |
| Physics | `jolt-perf`, `soft-body-lab` | `destruction-poc` |

### Where the audits disagreed

- **Animals.** One audit kept `animals-terrain-world-lab`, another dropped it. The four smaller labs play planned cycles; that
  page runs live policies. It stays, gains the cycles, and needs new terrain first.
- **`planet-surface-detail-spike`.** One audit called it shipped, another in progress. ER 063 still has visual judgements
  open, so it waits for **after-migration**.
- **`pmndrs`.** The graph shows no user, but a consumer template uses the billboard. It stays.
- **Animal scenario scripts.** One audit kept them, one dropped them. Undecided; they are in no batch.

### Removal order that matters

1. Both CDLOD copies go together: `terrain/cdlod` imports the copy in `celestial/surfaces/cdlod`.
2. Move `gpu-adapter-info.ts` out of `planet-shape-lab` first; two atmosphere labs import it.
3. Five pages share `cell-planet-25d-map`; move what survivors need before deleting it.
4. `cylinder-coast` imports water from `planet-showcase`, which imports `water-lod-spike`. None of these can go yet.
5. `jolt/example.ts` is core Jolt code despite its name.
6. `terrain/core/tiles` and `terrain/materials/tiles` contain identical files; keep `core`.
7. The main consumer app's map planet still needs that app's patch materials and level-0 patches files.

**Open decisions and assumptions.** See the current scoped review in [the plan](/docs/plans/105_engine-code-reduction.md).

**Checks.** Read-only research; no build, test or browser run. Rechecked by search: CDLOD importers, duplicate tiles, and the
absence of app users for `rapier`, CSM, wheeled vehicle, `scene-tree`, `life` and `cities`. Most other verdicts rest on one
audit. Before each deletion, search again for importers, selectors and uncommitted edits.

## History

Append dated findings, decisions, scope changes and verification. Do not erase earlier outcomes when a plan is superseded.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
