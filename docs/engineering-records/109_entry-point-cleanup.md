---
type: EngineeringRecord
title: "Entry point and example page cleanup"
description: "Fresh dated audit of library entry points, consumer usage and demo pages, with oldest-first removal candidates."
timestamp: 2026-12-26T00:00:00Z
tags: [engineering-records]
record_id: er-109
scope_history_schema: 1
plans:
  - /docs/plans/109_entry-point-cleanup.md
performance: []
---

# Engineering Record 109: Entry point and example page cleanup

Plan: [PLAN-109](/docs/plans/109_entry-point-cleanup.md).

## 2026-12-26 — Starting fresh

**Owner direction.** Bloat in the number of entry points; some unused, some needing rework. Treat pre-2026-12-11 work as potentially removable or redoable. Remove animals and life broadly, remove old pathfinding while keeping the recent pathfinding example, prune entry points not used anywhere, and order removal candidates by date (oldest more likely removed). Cross-check which applications/packages use each entry point through the agentic environment. Also clean up example pages until each kept entry point has dedicated page(s). This starts fresh from Plan 105 rather than resuming it.

**Method.** Read the 44 published entries from every `ng-package.json` under `projects/triangular-engine` (root plus 43 secondary entries). Read creation/last-commit dates from git history and counted non-spec/spec lines per entry. Imported every `triangular-engine` specifier in active consumer source across the workspace repositories listed by the agentic environment and in all 75 demo page folders; also checked tooling/playground scripts and internal library cross-entry imports. Excluded backups and stale checkouts from active usage: two old game checkouts using obsolete subpaths or marked old in git, one backup copy, throwaway bundles, and ignored output. Installed package snapshots can lag source; source imports are the reference. Consumer labels in this record are anonymized; the named repo-by-repo mapping stays in local working notes outside this public repository's docs.

**Checks.** Read-only audit; no build, unit test or browser run. Counts come from the repository import graph and git logs; consumer source was scanned without `node_modules`, `dist`, `ignore`, `tmp` or `artifacts`. Number 108 is already used by the active cloud-system branch (`Plan 108: One cloud system`), so this fresh pair uses 109 to avoid a duplicate. No code deleted yet.

## Snapshot

- Library: 44 public entries = core + 43 secondary entries; about 92k non-spec engine lines in the entry folders, plus specs.
- Demo app: 75 page folders. 71 were created before 2026-12-11; the four on/after are `planet-showcase` (2026-12-11), `cylinder-coast` (2026-12-15), `presence-planet` (2026-12-24) and `lod-water` (2026-12-24). Every page imports at least one engine entry or is a test-results/meta shell; all 75 currently have a route; 7 have no demo-index card.
- Active consumers found: seven game apps (one large main app, three medium/active apps, one small Vite app, plus core-only apps) and four tool/playground packages. Labels used below: **App A** main consumer (most entries), **App B** and **App C** large apps with world/terrain usage, **App D/E/F** smaller game apps, **App G** Vite app, **Tool H** internal web tool, **Tool I** internal service tool, **App J** playground, **Tool K** capture tool, plus core-only apps.
- No active repo imports: `agent-tools`, `animals` (and `/terrain`, `/water`), `cache`, `clouds`, `gpu-data-flow`, `life`, `navigation`, `scene-tree`, `scatter/tsl`, `characters/three`, `postprocessing`, `water/postprocessing`.
- `force-graph` is used only by Tool H (2 files) and is absent from the package README, entry-point guide and demo-app tsconfig path; `pmndrs` only by App J (2 files); `demo-kit` by Tool K playground scripts (4) plus 5 demo pages; `testing/core` by 4 tool scripts in App B and 1 tool script in App A plus `testing`'s re-export.
- Only `lod-water` and `presence`/`presence/render` were created on/after 2026-12-11. `lod-water` has no consumer app yet; `presence` is used by App A, App E and App F.

### Applications → entries used (active source)

| Consumer | Non-core entries imported |
| --- | --- |
| App A (main) | `atmosphere`, `celestial`, `cloud-volumes`, `development-map`, `image-compression`, `impostor`, `lod-surface`, `lod-surface/core`, `planet-material`, `presence`, `presence/render`, `procedural`, `scatter`, `terrain`, `terrain/core`, `testing`, `testing/core` (tool), `water`, `worldgen`, `worldgen/render`, `worldgen/render/core`; `life` only in unreferenced `core/life` files |
| App B | `lod-surface/core`, `terrain`, `testing/core` (tool scripts), `worldgen`, `worldgen/render`, `worldgen/render/core` |
| App C | `celestial`, `development-map`, `image-compression`, `meshoptimizer`, `terrain`, `terrain/core`, `testing`, `worldgen`, `worldgen/render`, `worldgen/render/core` |
| App D | `crowd-navigation` (6 files), `spline`, `worldgen/render/core` |
| App E | `presence`, `presence/render` |
| App F | `presence`, `presence/render`, `testing` |
| App G | `characters`, `procedural` |
| Tool H | `force-graph` |
| Tool I | `lod-surface`, `worldgen` |
| App J | `pmndrs` |
| Tool K | `demo-kit` (playground scripts only) |
| Other apps | core only |

### Removal candidates — oldest first by first commit

Status: **Remove (requested)** = owner already directed removal; **Candidate** = no app uses it and it can be removed after owner selection; **Conditional** = needs a consumer migration or fold first.

| Created | Entry point | Lines (code+spec) | Who uses it | Dedicated demo page(s) | Status / note |
| --- | --- | --- | --- | --- | --- |
| 2026-07-14 | `postprocessing` | 300+0 | No app; only `water/postprocessing`; old `water` page | `water` (via composer) | Candidate with water removal |
| 2026-07-22 | `water` | 4,229+1,458 | App A: 3 app files + 1 test (`GerstnerSurface`, presets, `WaterSample`) | `water`, `water-surface-spike`, `water-material-poc`, `water-lod-poc`, `water-cylinder-poc`, `water-sphere-poc` | Conditional after App A migrates to `lod-water`/local sample; superseded (ER 080) |
| 2026-07-25 | `water/postprocessing` | 290+80 | No app; old `water` page only | `water` | Candidate with water removal |
| 2026-08-05 | `life` | 1,524+527 | No live app; App A's two `core/life` adapter files and specs are unreferenced; demo only | `life-lab` | **Remove (requested)** |
| 2026-08-09 | `animals` | 5,019+3,566 | None outside own sub-entries | `animals-lab`, `animals-fish-worlds-lab`, `animals-worlds-lab`, `animals-herd-worlds-lab`, `animals-terrain-world-lab` | **Remove (requested)** |
| 2026-08-09 | `navigation` | 2,425+833 | None | `navigation-lab` | **Remove (requested)**; keep `crowd-navigation` (2026-11-08), used by App D + `crowd-navigation-grid` |
| 2026-08-16 | `animals/terrain` | 301+185 | None | 4 animal labs | **Remove (requested)** |
| 2026-08-16 | `animals/water` | 199+308 | None | 2 animal labs | **Remove (requested)** |
| 2026-08-29 | `clouds` | 4,269+355 | None | `cloud-puffs-lab` | Candidate; superseded by `cloud-volumes`; the active cloud-system branch wants the name back |
| 2026-09-02 | `characters/three` | 731+454 | No app; demo `characters-lab`; one spec import from `procedural` | `characters-lab` | Candidate (optional if skinned-mesh binding is wanted); `characters` core stays |
| 2026-10-13 | `scene-tree` | 981+0 | Zero usage anywhere (only a TSDoc mention in core) | None | Candidate |
| 2026-10-22 | `gpu-data-flow` | 957+429 | No app; only demo `planet-shape-lab` | `planet-shape-lab` | Candidate; part of parked experiments |
| 2026-10-28 | `scatter/tsl` | 120+58 | Zero usage anywhere (no app, demo or library import) | None | Candidate |
| 2026-11-18 | `cache` | 157+0 | No app; internally re-exported by core (`src/lib/cache/persistent-cache.ts`) and imported by `worldgen/core/planet-graph.ts` | None | Candidate to fold/hide, not a plain delete |
| 2026-11-29 | `agent-tools` | 716+292 | No app; only demo `scene-inspection-lab` | `scene-inspection-lab` | Candidate (new; keep only if agent integration with Tool H is still planned) |

Explicitly **not** candidates under the unused rule: `pmndrs` (App J, 2 files), `force-graph` (Tool H, 2 files), `spline` (App D), `development-map` (App A + App C), `image-compression` (App A + App C), `impostor` (App A + internal scatter), `meshoptimizer` (App C + internal `worldgen/render/core`), `testing/core` (App B/App A tools), `demo-kit` (Tool K + 5 pages).

### Kept / wanted entries

Well-used or current entries: core; `atmosphere`; `celestial`; `characters` (used by `procedural` 36 files and App G); `cloud-volumes` (pending the cloud-system branch replacement, App A 4 files); `crowd-navigation`; `demo-kit`; `development-map`; `force-graph` (Tool H only; needs docs or move decision); `image-compression`; `impostor`; `lod-surface` + `lod-surface/core`; `lod-water` (new); `meshoptimizer`; `planet-material`; `pmndrs`; `presence` + `presence/render`; `procedural`; `scatter`; `spline`; `terrain` + `terrain/core`; `testing` + `testing/core`; `worldgen` + `worldgen/render` + `worldgen/render/core`; and `water` only until its migration.

### Demo page cleanup groups (proposal; owner picks survivors)

| Topic | Current pages | Proposed survivor(s) | Candidate to merge/remove |
| --- | --- | --- | --- |
| Planet current | `planet-showcase` (Dec 11), `planet-scene`, `lod-surface-lab`, `atmosphere-planet`, `atmosphere-multi-lab`, `planet-material-extensions`, `slope-suitability-lab` | `planet-showcase`; `lod-surface-lab` for test harness | `planet-scene`, `atmosphere-planet`, `planet-material-extensions`, `slope-suitability-lab` |
| Worldgen / cell planet | `cell-planet-tsl`, `cell-planet-lab`, `cell-planet-25d-map`, `cell-planet-globe`, `cell-planet-map`, `cell-planet-morph-spike`, `cell-planet-morph-streaming`, `cell-planet-morph-streaming-lib`, `cell-subdivision-lod-lab`, `illustrative-cell-planet`, `planet-archetypes-lab`, `geological-features`, `tsl-webgpu-spike` | `cell-planet-tsl`, `cell-planet-lab`, `planet-archetypes-lab`, `cell-planet-morph-streaming`, `cell-planet-morph-spike` until consumers migrate | `cell-planet-25d-map`, `cell-planet-globe`, `cell-planet-map`, `cell-planet-morph-streaming-lib`, `cell-subdivision-lod-lab`, `illustrative-cell-planet`, `geological-features`, `tsl-webgpu-spike` |
| Terrain | `terrain-lab`, `terrain-composer-lab`, `river-lab`, `planet-terrain-sphere-lab`, `terrain-chunk-streaming-lab`, `terrain-chunk-optimizer-lab`, `csm-lab` | `terrain-lab`, `terrain-composer-lab`, `river-lab` (or fold into `terrain-lab`), `cylinder-coast` | `planet-terrain-sphere-lab`, `terrain-chunk-streaming-lab`, `terrain-chunk-optimizer-lab`, `csm-lab` |
| Water | `lod-water` (Dec 24) + six old water pages | `lod-water` | `water`, `water-surface-spike`, `water-material-poc`, `water-lod-poc`, `water-cylinder-poc`, `water-sphere-poc` |
| Clouds | `cloud-volumes-lab`, `cloud-puffs-lab` | Owner/cloud branch decides; likely `cloud-volumes-lab` until replacement | `cloud-puffs-lab` |
| Animals / life | `animals-lab`, `animals-fish-worlds-lab`, `animals-worlds-lab`, `animals-herd-worlds-lab`, `animals-terrain-world-lab`, `life-lab` | None | All six (requested removal; note `animals-terrain-world-lab` was freshly ported to `terrainSurface` but is not wanted) |
| Navigation | `crowd-navigation-grid`, `navigation-lab`, `capsule-crowd` | `crowd-navigation-grid`; `capsule-crowd` if it uniquely shows crowd+movement | `navigation-lab` |
| Characters | `character-studio`, `cat-space-program`, `capsule-human-sandbox`, `characters-lab`, `consensus-debrief` | `character-studio`, `cat-space-program`, `capsule-human-sandbox` | `characters-lab`, `consensus-debrief` |
| Flora / scatter | `flora-scatter-lab`, `scatter-lab`, `meadow-lab`, `flora-lab`, `flora-affordance-lab` | `flora-scatter-lab`, `scatter-lab`, `meadow-lab` | `flora-lab`, `flora-affordance-lab` |
| Parts / structures | `parts-lab`, `structures-lab` | `parts-lab`, `structures-lab` | — |
| Core / tools | `demo-index`, `audio-lab`, `vfx-lab`, `impostor-baker`, `development-map`, `offline-render-lab`, `scene-inspection-lab`, `multi-viewport-lab`, `camera-floating-origin`, `photo-mode-lab`, `ribcage-lab` | Keep dedicated entries as owner wants; `scene-inspection-lab` only if `agent-tools` stays | `planet-shape-lab` (parked 8.6k-line experiment; owner decision), `camera-floating-origin`/`photo-mode-lab` if not linked in intended docs |
| Empty/meta | `test-results`, `spikes-index`, `demo-index` | Keep as infrastructure | — |

### Documentation drift found

- `force-graph` has no row in the package README, `docs/entry-points.md` or the engine skill, despite being published and used by Tool H; its demo-app tsconfig path is also absent.
- `testing/core` is missing from the package README and entry-point guide; `characters/three`, `lod-surface/core`, `animals/terrain`, `animals/water`, `water/postprocessing`, `testing/core` and `worldgen/render/core` have no local README. `entry-points.md` also omits `celestial`, `characters`, `characters/three`, `clouds`, `impostor`, `navigation` and `testing/core`.
- Remove these rows/guides with the corresponding entry rather than documenting dead entries first.

## History

Append dated findings, decisions, scope changes and verification. Do not erase earlier outcomes when a plan is superseded.

### 2026-12-26 — Animals, life and navigation removed

**Decision (owner).** Approved the first removal batch: `triangular-engine/animals`, `animals/terrain`, `animals/water`, `life` and `navigation`, with their seven demo pages.

**Removed.** Deleted the three entry folders (`animals`, `life`, `navigation`) with their specs and READMEs, the five animal lab pages (`animals-lab`, `animals-worlds-lab`, `animals-herd-worlds-lab`, `animals-fish-worlds-lab`, `animals-terrain-world-lab`), `life-lab` and `navigation-lab`. Removed their paths from the root and demo-app tsconfigs, their test includes and test targets, their package scripts, their routes and demo-index cards, their README/entry-point rows, and the now-empty `fauna` demo category. Updated the demo-index tests and placeholder accordingly.

**Migrated.** `flora-affordance-lab` imported `stepArrival` from `triangular-engine/animals`; it now marks the next perch socket occupied directly, and its copy/description no longer mentions the animal library. `crowd-navigation` and `crowd-navigation-grid` remain unchanged.

**Keep / follow-up.** `crowd-navigation` remains the recent pathfinding implementation. The main consumer app still has two unreferenced `core/life` adapter files and specs; that repository has unrelated working changes, so they were not edited here and must be deleted when it takes the next engine package.

**Checks.** Library build (`npm run build:triangular-engine`) passed. Demo app development build passed. Demo app app/spec TypeScript checks passed. `demo-index.component.spec.ts` passed 11/11 in headless Chrome. Library headless unit suite ran 2384 tests with 2380 passing and 4 failures in specs untouched by this removal (failure names were not captured before the log was lost; a repeat run disconnected at 332/2384 on a Chrome ping timeout). Search found no remaining import, route, card, guide row, tsconfig alias or test target referring to the removed entries or pages. No visual browser pass was run for the small `flora-affordance-lab` UI copy/control change.

**Combined-tree check after merging the latest target.** Target moved to Angular 22 / TypeScript 6 while the shared installed dependencies are still Angular 20 / TypeScript 5.9. The two tsconfig conflicts were resolved keeping the target's relative path layout and root `paths` while dropping the five removed entry paths. Re-running build/type-check after that merge fails only on the target's new `ChangeDetectionStrategy.Eager` API because the new dependencies are not installed. The removals were verified on the pre-merge tree; combined verification waits for the dependency install, so the branch is kept unmerged.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
