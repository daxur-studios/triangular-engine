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

## Generated surface detail trial

**Proposed continuation of life and settlements.** Can we follow one road between a wood and a village, pull back to a flat map and return without anything moving, popping or turning into a dark smear? Start on the generated showcase behind a switch. Keep Caldera Bay and the [earlier detail spike](http://triangular-demo.localhost:4200/planet-surface-detail-spike) as controls. [Plan 063](063_planet_surface_detail_lod.md) supplies experiments and public building blocks. Build the layout and transitions afresh. No dependency on either page from library code.

### One placement, several ways to draw it

1. **Choose the site.** Start with seed 3. Find reachable dry land by water with room for a street, a stand of trees and a crossing. Rank candidate cells by access, slope and usable area with stable ties. Save the search result for repeat flights. Report a failed search instead of silently using the authored bay.
2. **Reserve space in order.** Generate relief and drainage, reserve channels and steep ground, then bridgeheads, road widths, plots and entrances. Grade only approved footprints, protect drainage, then sample the finished ground at corners, roots and road joints. Reject unsupported lots. Grow from a market along streets, subdivide frontage and leave gaps for yards. A larger town adds side streets and a second centre. Fill the remaining suitable ground with patches of canopy, clearings, understory and rock. Preserve deliberate garden trees.
3. **Keep stable anchors.** Per feature store a stable ID, source revision, owner cell, body-fixed anchor, orientation, dimensions and footprint or centreline. Index all intersected tiles. Assign one owner at boundaries. Derive decoration from independent seed, layer and site keys. Editing a lane must leave unrelated roofs and groves unchanged. Use [planet scatter](../../projects/triangular-engine/scatter/README.md#planet-scatter) for repeatable local samples. Avoid enumerating a planet of pebbles.
4. **Draw from those anchors.** Keep broad cover at coarse resolution. Generate sharper unlit tiles around the camera in a bounded worker queue. Reuse the same shapes for close instanced geometry and surface marks. Keep a coarser parent visible until a replacement is ready. Cancel stale work, reject late revisions and evict unused tiles and buffers. Edits dirty the old and new bounds, overlapping neighbours and coarse parents. Rebuild the affected area and swap the tile and its instances together. Sun and camera changes must never regenerate the layout.

| Feature | Close | As it recedes | When too small |
| --- | --- | --- | --- |
| Pebbles and boulders | Instanced shapes and contact shade | Flecks or larger rock footprints with size-dependent fade | Lose each fleck. Keep only outcrop colour where rocks cluster. |
| Forest | Trunks, varied crowns and light through gaps | Same crown positions and lit edges, then filtered canopy coverage | Preserve the grove silhouette, roads, clearings and river gaps. |
| Village and town | Entrances, walls, roofs, larger hall | Shed detail first, then aligned roof shapes and courtyards | Keep neighbourhood outlines and wider streets. Taller landmarks last longer. |
| Routes | Ground paint, ruts, edges and bridge deck | Filter centreline and shoulders by pixel width | Lose paths before arterial roads. Keep selectable routes in a separate overlay. |

**Use projected size.** Start with [the scatter helper](../../projects/triangular-engine/scatter/core/scatter-fade-band.ts) at 12 to 4 pixels for the mesh handoff. Compute from actual drawing height and field of view. Use projected bounds for tilted, orthographic and bent views. Start losing isolated surface marks between 2 and 0.5 pixels. Tune by class and test both travel directions. Measure width separately from length on roads. Use the same fade factor for complementary coverage near and far, with stable object-space sampling and a small margin for loading and eviction. No duplicate full-strength silhouettes or shadows. Try a middle proxy only if oblique views lose volume.

**Keep the ground crisp.** Compare analytic outlines for sparse roads and roofs with tiled masks for dense districts. Use edge padding, filtered mip levels preserving area and oblique filtering where supported. Check [flat feature](../../projects/triangular-engine/planet-material/README.md#flat-features-runways-roads) segment and page limits before reuse. A busy intersection must not lose a branch when lists fill. Dirt, stone and later rail share a centreline and width profile. Bridge spans retain a separate raised deck and matching map footprint. Keep track details out of distant views.

**Light once.** Separate ground colour and roughness from contact shade, surface normals and direct sun. Test the cloud shell's ground shadow as a live sunlight factor across terrain, water and meshes. Combine it once with the tree or building shadow. Check [lighting inputs](../../projects/triangular-engine/planet-material/planet-lighting.ts) on the selected material first. A surface colour layer alone cannot provide that contract. Compare short attached shadows with filtered canopy shade at low sun. Keep sky light in shade. Do not restore the rejected height march or multiply cloud darkness into the base colour a second time.

**Flatten safely.** First transfer unsupported geometry and directional shadows to their surface forms while the globe is still round. Only then bend it. Keep the same anchor under the pointer. Reverse after globe geometry and buffers are ready. Test jumping directly to the map, reversing mid-flight and changing projection during a tile load. If the handoff needs a camera retreat, make it explicit and measure it. Check pole material coverage separately.

### Build order and exit tests

**Settled planets.** Open [seed 3](http://triangular-demo.localhost:4200/planet-showcase?seed=3&detail=world), [17](http://triangular-demo.localhost:4200/planet-showcase?seed=17&detail=world) or [42](http://triangular-demo.localhost:4200/planet-showcase?seed=42&detail=world). Use Fly for the full return trip. Compare the same crossing at Bridge, Towns, Region and Globe. The arrows move the close-up texture to the selected district. Check the road edges, the tree line over the snow and the deck at both banks. Record actual site counts when placement runs out of usable river frontage. Compare two towns, 24 towns and maximum accepted pairs, then introduce sparse and full woodland at that last setting. See [scaling measurements](../engineering-records/094_planet-showcase.md#2026-12-15--settled-planets).

**Regional roads.** Use Follow road to travel between crossings, starting with the best-lit route. Repeat to see another connection. Check that both ends meet streets, trees leave room for the road, and routes stay on dry land. Compare a new world with its cached reload, including the height field, river mask, towns, forest and route geometry. Measure the first build, restore and camera pan separately from the repeatable zoom. See [regional measurements](../engineering-records/094_planet-showcase.md#2026-12-15--regional-roads).

**Startup and flight costs.** Measure from navigation through a submitted frame with baked land, water and towns. A flat placeholder and a cache hit alone do not qualify. Compare the serial baker with bounded parallel generation on identical seeds and check geometry hashes on reload. Use [the seed 17 flight suite](http://triangular-demo.localhost:4200/planet-showcase?seed=17&detail=world&testSuite=inhabited-17&testVersion=1) for the quadtree and clipmap comparison. Separate time between ticks, engine work and GPU samples before changing the renderer. See [startup and flight evidence](../engineering-records/094_planet-showcase.md#2026-12-15--startup-and-flight-costs).

**River towns.** [Seed 3](http://triangular-demo.localhost:4200/planet-showcase?seed=3&detail=valley) opens at Towns. Follow road pans from the western hall to the eastern hall. Fly visits the longer bridge from orbit and returns. Check the island below the first deck, the shorter span by the fields and the conifer gaps along the banks in both Auto and Paint. The town sites and alignment are hand placed for this river network. [Single settlement](http://triangular-demo.localhost:4200/planet-showcase?seed=3&detail=valley&layout=single) retains the previous miniature camera. See [crossing measurements](../engineering-records/094_planet-showcase.md#2026-12-15--river-towns). Before generalising, choose both crossings from drainage on another seed and check the full road width against the banks.

**Scale review.** The metre-scale trial lost the settlement too early. Compare the [original](http://triangular-demo.localhost:4200/planet-showcase?seed=3&detail=valley&scale=real) and miniature on the same seed. Look for a clearing at globe distance, a distinct hall, street, fields and woodland at Region, and separate roofs with clear paths at Village. Treat the exaggerated footprints as artwork. Movement, population and costs must stay independent of mesh dimensions. Check how the composition fits adjoining cells before applying it elsewhere.

[First valley](http://triangular-demo.localhost:4200/planet-showcase?seed=3&detail=valley) is available for visual review. [First comparison and repeat commands](../engineering-records/094_planet-showcase.md#2026-12-14--first-valley-reference-result) cover the four settings. Review the painted canopy, the close pebble fade and the visible meadow boundary before expanding.

- [ ] **Reference flight.** Fix camera, viewport, terrain selector, sun and seed. Record terrain alone, then the same route with one generated street, two roof sizes, grove edge and rocks. Force mesh, ground-only and automatic modes at identical poses. Pause on either side of each fade. Bring the first comparison back here before scaling.
- [ ] **Lighting and projection.** Repeat uphill and downhill at noon and sunset. Move one cloud across the street and crowns. Stop at 0, 1, 5, 50 and 100 percent map and reverse. Reject sliding shade, detached roots, doubled roofs, brightness steps, or a blank frame. Compare stills and motion, including a slow hover across a threshold.
- [ ] **Growth and streaming.** Grow a village, extend a lane through a grove, remove a building, then undo. Check IDs, clearances, tile boundaries and restored hashes after eviction and reload. Repeat on seed 17 and a seam fixture. Increase visible settlements until the first budget miss. Check memory settles on repeated trips.
- [ ] **Cost and reuse.** Follow the measurement protocol above. Isolate generation, tile build, upload, visible instance count, residency, frame and GPU costs, worst hitch and draw calls. Compare terrain alone, ground detail, automatic detail and full weather on identical passes. Keep the simplest variant meeting both visual and performance goals. Expose only proven missing capabilities through public APIs. Exercise them from a second host with no demo imports.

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
