---
type: Plan
title: "Entry point and example page cleanup"
description: "Reduce library entry points and demo examples to a clearly used, documented set, starting with a fresh dated audit."
timestamp: 2026-12-26T00:00:00Z
tags: [engineering-records]
record: /docs/engineering-records/109_entry-point-cleanup.md
map_schema: 1
document_id: plan-109
initiative_id: "entry-point-cleanup"
performance: []
---

# Plan 109: Entry point and example page cleanup

Status: **in progress**. Evidence and decisions: [ER 109](/docs/engineering-records/109_entry-point-cleanup.md).

<!-- tri:scope -->

## Intended outcome

A small, clearly defined set of library entry points that consumer apps and the demo app actually use or want. Every kept entry point has a dedicated demo page or pages, and every entry point without a live app or wanted purpose is removed with its code, specs, aliases, guides and example pages. Older entries are reviewed first; the audit and candidate list are new rather than a continuation of Plan 105.

Constraints:

- Start from a fresh audit of the current tree and consumer repositories through the agentic environment, not from Plan 105's phase state.
- Order removal candidates oldest-first by first commit date. Anything created before 2026-12-11 is eligible for review, not automatically removed.
- `animals`, `animals/terrain`, `animals/water`, `life` and the old `navigation` entry are explicitly targeted for removal. Keep the recent `crowd-navigation` implementation and its example.
- Each removal batch needs the owner's selection or approval. Do not delete a used entry until its consumer app has a replacement plan or the owner approves the consumer change.
- Other sessions edit the route table, demo index and planet pages; changes touch only the lines a removal needs.

Out of scope: new features, rewriting retained libraries, and the active cloud-system work on its separate branch beyond noting shared entry names.

## Phases and acceptance

- **audit** — Fresh inventory of published entry points and demo pages with creation dates, size, consumer usage, internal dependencies and page coverage. Acceptance: matrix and oldest-first candidate list recorded in [ER 109](/docs/engineering-records/109_entry-point-cleanup.md); done.
- **animals-life-navigation** — Remove `triangular-engine/animals`, `animals/terrain`, `animals/water`, `life` and `navigation`, their five animal labs, `life-lab` and `navigation-lab`, aliases and guide rows. Also remove the main consumer app's unreferenced `core/life` adapters and specs when its package updates. Acceptance: library and demo builds pass, unit tests match baseline, no import/route/card/guide names a removed entry or page, and `crowd-navigation` with `crowd-navigation-grid` remains.
- **unused-removals** — Remove the owner-selected zero-app entries from the audit candidates (`postprocessing`/`water/postprocessing` with water, `clouds`, `characters/three`, `scene-tree`, `gpu-data-flow`, `scatter/tsl`, fold `cache`, optional `agent-tools`), their code/specs/docs and solely dependent pages. Acceptance: each selected entry has no import, route, card, guide, token-map or package metadata reference; build and tests pass; `triangular docs records check` passes.
- **water-migration** — Move the main consumer app's active water sampling off the old GLSL `water` entry to `lod-water`/local sea-state data, then remove `water`, `water/postprocessing`, `postprocessing` and the six old water pages. Acceptance: the consumer app builds against a fresh engine package with no old water import; the replacement behaviour is checked; `lod-water` and its demo page remain; old water pages are gone.
- **pages** — Consolidate example pages to one or more dedicated pages per kept entry point using the survivor groups in ER 109, removing superseded duplicate labs and updating routes, cards and links. Acceptance: every kept entry point has a linked dedicated page; no orphan or duplicate lab remains unexplained; demo build and tests pass.
- **docs** — Bring the package README, entry-point guide, engine skill, CHANGELOG, token map and entry READMEs in sync with the final entry-point set and page map. Acceptance: no active guide points at removed code; `triangular docs records check` and package docs checks pass.

## Relationships

- **supersedes**: [Plan 105: Engine code reduction](/docs/plans/105_engine-code-reduction.md)
- **related-to**: [Plan 080: LOD Water](/docs/plans/080_lod-water.md)
- **related-to**: [Plan 086: Island crowd navigation](/docs/plans/086_island-crowd-navigation.md)

<!-- /tri:scope -->

## Current phase status

| Phase    | State   |
| -------- | ------- |
| audit | done |
| animals-life-navigation | done |
| unused-removals | planned |
| water-migration | planned |
| pages | planned |
| docs | planned |

<!-- tri:review version="1" scope-hash="4523fab2dd521b7ce3ae1c2ee4362128a3278f6116f5b4a59ff6825080ef8293" reviewed="2026-12-26" reviewer="agent" -->
<!-- tri:item id="Q1" kind="intent" applies-to="animals-life-navigation" blocks="animals-life-navigation" state="resolved" -->

- [x] May the animals, life and old navigation removal batch proceed?
  - Why it matters: it deletes three entry-point families and seven demo pages, and removes the main consumer app's unreferenced `core/life` adapters/specs.
  - Resolution: Owner approved on 2026-12-26.
  - Next action: Removed and verified; the main consumer app's unreferenced `core/life` files remain a follow-up in that repository while it has unrelated working changes.
    <!-- /tri:item -->
<!-- tri:item id="Q2" kind="intent" applies-to="unused-removals" blocks="unused-removals" state="open" -->

- [ ] Which unused/no-app entry points from the audit list should be removed?
  - Why it matters: it decides how many secondary entry points remain; `cache` needs folding rather than a plain delete, and `water/postprocessing` waits on water migration.
  - Next action: owner picks from the oldest-first table in ER 109.
    <!-- /tri:item -->
<!-- tri:item id="Q3" kind="intent" applies-to="water-migration" blocks="water-migration" state="open" -->

- [ ] May the main consumer app migrate off the old `water` entry so old water and its pages can be removed?
  - Why it matters: the main consumer app still uses `GerstnerSurface`, presets and `WaterSample` in active source; deleting `water` before migration breaks its build.
  - Next action: owner confirms migration; then update the consumer app and remove the old water entries/pages.
    <!-- /tri:item -->
<!-- tri:item id="Q4" kind="intent" applies-to="pages" blocks="pages" state="open" -->

- [ ] Which duplicate example-page groups should be merged or deleted?
  - Why it matters: 75 demo pages include many pre-December labs; keeping the wrong survivor loses unique demonstrations.
  - Next action: owner reviews the page groups in ER 109 and picks survivors.
    <!-- /tri:item -->
    <!-- /tri:review -->

## Delivery progress

- 2026-12-26: fresh audit recorded in ER 109; 44 published entries and 75 demo pages counted, consumer usage cross-checked across workspaces; no code deleted yet. Plan 105 is superseded for this cleanup.
- 2026-12-26: `animals` (with `/terrain` and `/water`), `life` and `navigation` entries and their seven demo pages removed; `flora-affordance-lab` no longer depends on the animal library; `crowd-navigation` and `crowd-navigation-grid` remain.
