---
type: Plan
title: "Planet Showcase"
description: "One Voronoi world from orbit to a populated shoreline."
timestamp: 2026-12-11T00:00:00Z
tags: [engineering-records]
record: /docs/engineering-records/094_planet-showcase.md
map_schema: 1
document_id: plan-094
initiative_id: "planet-showcase"
performance: []
---

# Plan 094: Planet Showcase

Status: **planned**. Evidence and decisions: [ER 094](/docs/engineering-records/094_planet-showcase.md).

<!-- tri:scope -->

## Intended outcome

Build one playable-camera demo of a small curved world. At regional altitude the eye should follow a branching river from a volcanic ridge through a green clearing to a turquoise bay. A forest frames one bank. A harbour and smaller settlement occupy the other, linked by a bridge. Keep the horizon visible and clouds sparse enough to read the land.

Use one fixed seed with authored feature positions for the first composition. Preserve exact Voronoi ownership and picking. Blend surface colour and roughness across boundaries while keeping distinct biome patches. A debug outline must explain which cells own a feature. Defer arbitrary seed coverage, economy simulation and consumer integration.

## Phases and acceptance

- **reference** — Establish a dedicated Planet Showcase page with the current planet renderer. Save the seed, sun, viewport, quality settings and a repeatable camera path. Acceptance: reload reproduces the globe, oblique bay, river mouth and low shoreline views. Record the current water and water-off costs before changing shading.
- **geography** — First visual milestone. Compose the uninhabited region with vegetation, buildings and clouds disabled. Acceptance: a crater breaks the ridge silhouette, rock gives way to soil and grass, tributaries join a widening channel with visible banks, and shallows trace the bay. No straight cell seams, detached water or steps at detail changes during the descent.
- **water** — Run a fresh material experiment as soon as the bay and river mouth exist. Acceptance: compare the three modes below, record a keep, simplify or discard decision and carry only the winning default into later phases. Geography can pass with existing water.
- **life** — Add grouped canopies, edge clearings, cloud shadows and atmospheric depth. Acceptance: forests leave channels clear, remain recognisable at distance and retain their footprint as geometry replaces texture. No simultaneous double canopy or abrupt disappearance on ascent.
- **settlements** — Design a fresh layout around harbour access, terrain and a bridge crossing. Acceptance: distinguish port, neighbourhood and village at regional scale. At street height roads meet entrances, bridge ends meet land, and trees clear footprints. Distant textures preserve street and roof placement.
- **combined** — Replay the full trip in both directions with all winning features enabled. Acceptance: report visual defects and combined timings against the target below. Resolve regressions or explicitly document a reduced quality preset before calling the scene ready.

### Shared geography

Store stable feature IDs, affected cells and shapes extending across cell edges. Sample the same final ground height for meshes, placement and collision where enabled. Start with a crater depression, raised rim and rocky apron. For rivers retain drainage junctions, smooth paths inside the valley, vary width with flow and carve a bank profile. Check a confluence, a cell crossing and the tidal outlet before scaling up. Reserve wet ground and steep slopes before placing trees and roads.

### Fresh water comparison

Freeze the shoreline, planet curvature, camera, exposure and sun. Switch between off, existing and fresh in the same scene. Start the fresh version with depth-coloured shallows, sky reflection at grazing angles and small moving normals that fade with distance. Add a narrow breaking edge only where it helps. Leave open-ocean wave simulation out of this pass.

At the bay, compare shelf depth and the readability of islands. At the outlet, reject a visible join or foam running uphill. At the shore, orbit into the sun and check shimmer, floating edges and clipping. Repeat in motion after forests and clouds arrive. Keep the existing default on a tie. If only the shallows win, test that change alone.

### Measurement

Provisional target for planning only: 60 fps at 1920 × 1080, pixel ratio 1 on an RTX 3080. Record actual adapter and renderer. Warm up, then replay three identical runs per mode on the same hardware. Compare median and p95 frame time, GPU time when available, draw calls, texture memory where measurable and worst transition hitch. Use 16.7 ms p95 for the full scene as the proposed gate. Report water cost relative to off and existing. Keep cold compilation separate. Never infer hardware speed from software rendering.

<!-- /tri:scope -->

## Current phase status

| Phase | State |
| --- | --- |
| reference | planned |
| geography | planned |
| water | planned |
| life | planned |
| settlements | planned |
| combined | planned |

<!-- tri:review version="1" scope-hash="0848213f55ab66ea6f93549f01ff32555adbc8c2d8d9bf9dc1f9389bf451051e" reviewed="2026-12-11" reviewer="agent" -->
<!-- tri:item id="Q1" kind="intent" applies-to="combined" blocks="combined" state="open" -->

- [ ] Confirm the target hardware and frame budget before final acceptance.
  - Why it matters: the first measurements determine how much room remains for vegetation and settlements.
  - Next action: record the reference run and propose a quality setting based on the measured cost.
    <!-- /tri:item -->
    <!-- /tri:review -->

## Delivery progress

Record dated milestones, evidence and material changes in the linked Engineering Record.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.
