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
| Physics | ribcage (separate library) | `rapier` now; `jolt` after the main consumer app migrates | Owner direction, 2026-12-16; `rapier` already has no user |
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
| Physics | `ribcage-lab` | `destruction-poc` now; `jolt-perf`, `soft-body-lab`, `water-buoyancy-poc` with Jolt |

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
5. `jolt/example.ts` is core Jolt code despite its name; it stays until the **jolt** phase.
6. `terrain/core/tiles` and `terrain/materials/tiles` contain identical files; keep `core`.
7. The main consumer app's map planet still needs that app's patch materials and level-0 patches files.

**Open decisions and assumptions.** See the current scoped review in [the plan](/docs/plans/105_engine-code-reduction.md).

**Checks.** Read-only research; no build, test or browser run. Rechecked by search: CDLOD importers, duplicate tiles, and the
absence of app users for `rapier`, CSM, wheeled vehicle, `scene-tree`, `life` and `cities`. Most other verdicts rest on one
audit. Before each deletion, search again for importers, selectors and uncommitted edits.

## History

Append dated findings, decisions, scope changes and verification. Do not erase earlier outcomes when a plan is superseded.

### 2026-12-16 — Ribcage replaces both Rapier and Jolt

**Decision (owner).** The engine is moving away from both Rapier and Jolt to ribcage. The first draft of this record listed
`jolt` as the current physics; that was wrong about direction. The tables above are corrected and the plan has a **jolt** phase.

**Finding.** Jolt cannot be removed yet. The main consumer app still runs its normal world on Jolt and enables ribcage by an
option; about 100 of its source files import Jolt, two thirds of them example pages. Its migration plan is in progress and
lists full solid surfaces, performance comparisons and the default switch as open. Ribcage's own rigid-solids milestone
(shapes, static meshes, queries) is at 0%. No other checked app imports Jolt; a project scaffolding tool still offers it.

**Finding.** In this repository the Jolt entry is about 7.8k lines, of which about 1.2k (wheeled vehicle, leg, fountain) are
in the **unused** phase already. Outside it, only `water/jolt` in the library and about a dozen demo pages import it. The
terrain and scatter collider adapters inside `jolt` have no ribcage counterpart here.

### 2026-12-16 — First deletions: eight example pages and their code

**Decision (owner).** Delete `takram-clouds-spike`, `takram-clouds`, `takram-mini-planet`, `takram-cylinder-clouds`,
`destruction-poc`, `cities-lab`, `character-lab` and `cdlod-planet-lab`, with the code that operates them.

**Removed.** About 24k lines: the pages, routes and cards; the uncompiled Takram tree; `procedural/cities`; and both CDLOD
copies (`terrain/cdlod` with v3, `celestial/surfaces/cdlod`). The old page addresses no longer resolve.

**Kept.** `createPlaneSurfaceSampler` and `createCylinderSurfaceSampler` lived inside the CDLOD folder but are general, so
they moved to `celestial/surfaces/shaped-surface-samplers.ts`.

**Changed order.** The plan has consumer apps drop CDLOD before the engine. The owner approved the engine side first. Installed
packages keep working, but one consumer app cannot take a new engine package until it drops CDLOD.

**Ported.** `animals-terrain-world-lab` was the last demo user of CDLOD. It now draws with `terrainSurface`, with patches
built in workers and a flat second surface as the sea. Its terrain colours are simpler, and the quality buttons are gone. The
old page also passed cylinder positions to the sampler in the wrong layout; rendered ground and animals now share one mapping.

**Finding.** Sampling a planet patch takes about 250 ms, so one worker needed over a minute to fill the view. Up to six workers
and a limit of 200 patches bring that to about 10 seconds on the owner's laptop.

**Checks.** Library build and demo type check pass. Headless hardware-GPU run of the ported page: all three shapes and the moon
preset stream fully with no console errors. Main unit tests: 2335 of 2337 pass; the two failures are the LOD morph sweep
benchmarks, which their own comments say fail on purpose. Celestial tests: 314 of 315 pass; the failure is the stock base
shore-height test in `stock-bodies.spec.ts`, whose code this batch did not touch. It went unseen because `npm test` does not
include the `celestial` specs. Demo tests: 1109 of 1111 pass; the two failures are the launch-link (`testMode`) specs already noted
in ER 069. Not compared: the ported page's look against the old one.

### 2026-12-17 — Rapier removed

**Decision (owner).** Remove what is completely safe, such as Rapier. Keep the puff clouds and `cloud-puffs-lab` for now.
The rest of the **unused** batch waits until the owner has watched a short clip of each example page.

**Removed.** `triangular-engine/rapier` and the `@dimforge/rapier3d-compat` dependency. No engine, demo or consumer source
imported it. `@types/three` still brings its own older copy as a type dependency.

The owner also reports that the consumer app has dropped CDLOD.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->

## 2026-12-24 · Water follow-up

**[decision]** The proposed promotion of the old water spike above is historical. [ER 080](/docs/engineering-records/080_lod-water.md) starts a new implementation. Retain the old routes and dependencies until their consumers migrate.

## 2026-12-26 - Rapier and Jolt removed

**Decision (owner).** The main consumer app is Ribcage-only, and the owner asked for all Rapier and Jolt usage to be removed from this workspace. Also remove the remaining `trail-lab` page; the `trail` entry point was then kept, and removed in the follow-up below.

**Removed (Rapier).** Finished the Rapier removal started on 2026-12-17: the entry point and dependency are gone, and remaining active guide references to the removed `physics` components are gone from the README, component list, selector list, getting-started snippets and basic-scene example.

**Removed (Jolt).** Deleted `triangular-engine/jolt` and `triangular-engine/water/jolt`, the `triangular-engine-jolt` skill, the `jolt-physics` dependency and peer metadata, Jolt path aliases, Angular external-dependency settings, and `ng add --physics=jolt` support. Removed all Jolt imports, route guards, controls and helpers from the demo app. Active guides, README, skill, selector list, troubleshooting, changelog, and `.daxur/token-map.json` were updated; historical plans, ERs and changelog entries remain unchanged.

**Demo pages removed.** `jolt-perf`, `soft-body-lab`, `water-buoyancy-poc` (Plan 105 Jolt-only pages), `scatter-physics-lab` (only demonstrated the Jolt scatter collider adapter and impact-momentum rover; `scatter-lab` remains), `planet-physics-lab` (only demonstrated Jolt RVec3 planet physics; `cell-planet-lab` keeps the pure collider-patch debug overlay), `vehicle-trail-lab` and `trail-lab` (owner requested removing the trail lab too; the `trail` entry point was kept at that point and removed below).

**Demo pages kept without Jolt.** `terrain-lab` keeps multi-surface streaming and BSP-parity LOD; `parts-lab` keeps procedural parts, sockets and articulation; `structures-lab` keeps structures, sockets, footprints and the instancing benchmark; `flora-scatter-lab` keeps scatter placement, wind sway, socket picking and trunk collider descriptors. Their Jolt drop tests, character/collider UI, route guards and physics dependencies were removed. Cross-links in `meadow-lab` and `cell-planet-lab` were updated.

**Retained pure data APIs.** `buildColliderPatch`, procedural collider descriptors and scatter collider helpers stay because they have no Jolt dependency; their comments now describe generic physics consumers. `scatter-physics-residency` remains exported but has no demo consumer.

**Checks.** `pnpm install --lockfile-only --offline --ignore-scripts --frozen-lockfile` verified the lockfile; schematics type check and tests 11/11 passed; demo-app TypeScript compile passed; `node --test scripts/engineering-records.spec.mjs` 20/20 and `triangular docs records check` passed. `ng build triangular-engine` passed. The production demo build stopped only at the pre-existing 16 kB budget for `character-studio-page.component.scss` (16.79 kB; file unchanged from `master`); the development demo build (`ng build demo-app --configuration development`) passed. Demo-index Karma specs passed 11/11.

## 2026-12-26 - Trail entry point removed

**Decision (owner).** After `trail-lab` was removed and the physics branch was merged, the owner asked to remove `triangular-engine/trail` too. Its only remaining consumer was BSP's `DamageDecalRenderer`, which was dead code: no BSP component passed `damageDecals`, and its old `damage-decals` example was already gone. Remove both rather than move the stamp helper.

**Removed.** Deleted `projects/triangular-engine/trail`, its path aliases in the root and demo-app tsconfigs, and its rows in the engine README, entry-point guide and engine skill. BSP removed `src/app/shared/effects/damage-decal-renderer.ts` (+ spec) and the unused `damageDecals` input, renderer wiring, part-instance helper and helper spec from `vessel-parts-view`. The `triangular-engine/trail` entry point no longer exists and has no replacement.

**Checks.** `node --test scripts/engineering-records.spec.mjs` and `triangular docs records check` passed; `ng build triangular-engine` passed; demo-app TypeScript compile passed. BSP app/spec TypeScript checks and focused Karma for the vessel-parts view passed. No live browser audit was run; no package files changed.
