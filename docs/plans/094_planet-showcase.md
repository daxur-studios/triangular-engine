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

## First playable trial (proposed follow-up)

Report Earth as ready to try in a separate game once the following checks pass. Keep the authored bay as a regression scene. The trial can use simple buildings while procedural city art evolves.

- [x] Separate generated terrain from Caldera Bay in the showcase. Compare `/planet-showcase?seed=3`, `?seed=17` and `?seed=42` at 600 km radius without bay relief, drainage exclusion, water override or local props. Keep the original route as the authored reference.
- [x] Share Earth relief and river carving through the engine. Check body-local ground against final texels on two generated worlds and repeat grading on a fresh bake.
- [ ] An opt-in engine entry point accepts the caller's seed, radius, cell data and body transform. Demonstrate two seeds and two radii without importing demo code.
- [x] Test one sub-texel tangent pad in the generated showcase on three slopes. Check ground queries, removal and restored heights, then bracket rendered depth within 5 cm across the apron.
- [ ] Generate relief and river cuts before applying the caller's base grading. Compare rendered ground, placement height and collision contacts at a slope, a bank and a small graded pad centred between global texels. Record the maximum error against the game's contact tolerance, including after a terrain rebuild.
- [ ] Place a city footprint and a base by cell and surface coordinates. Reload, move the origin and switch globe to map and back. Check ownership, picking, footprints and surface alignment. Keep gameplay coordinates stable through the visual morph.
- [ ] Compare the current and proposed paths with physics running. Measure bake time, GPU time, p95 frame interval and worst hitch on descent and base placement. Verify that disabling the trial restores the existing path.

## Later worlds (proposed follow-up)

Keep the Earth-like bay as the visual and performance baseline. Reuse the same cell ownership, picking, border overlay, sphere-to-map morph and camera controls. As layers change, keep radius, relief, surface materials and sky settings configurable. Allow a world to omit water, drainage, vegetation, settlements and weather without generating their data or paying their render cost. Reuse the atmosphere work in [Plan 049](049_morphing_planet_atmosphere.md).

1. **Moon** - Start with an airless world. Test overlapping impact craters across cells, raised rims, ejecta and dark plains under low sunlight. Check that depressions below the reference radius stay dry and the limb has no glow.
2. **Mars** - Add dusty plains, an escarpment, dry channels and polar caps. Reuse channel carving independently of flowing water. Check thin haze and a blue sunset from the surface.
3. **Venus** - Show continuous bright cloud cover from orbit, a diffuse amber descent and volcanic plains below the deck. Check that dense haze obscures distant terrain without losing nearby relief. Measure the cost of the descent separately.

For each world capture orbit, regional, surface and flat map views. Replay a fixed descent scaled to radius and compare GPU time, p95 frame interval and peak memory on the same hardware. Switch back to the bay and check for leaked layers or changed lighting.

## Delivery progress

Record dated milestones, evidence and material changes in the linked Engineering Record.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.
