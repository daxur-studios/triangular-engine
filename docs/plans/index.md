---
type: Index
title: Plans
description: Current and historical implementation plans with reciprocal Engineering Record references.
timestamp: 2026-10-17T00:00:00Z
tags: [plans, index]
---

# Plans

| Plan | Status | Engineering Record |
| --- | --- | --- |
| [Optional Scene Tree and Game Install](/docs/plans/043_optional_scene_tree_and_game_install.md) | done | [Evidence](/docs/engineering-records/043_optional_scene_tree_and_game_install.md) |
| [Reusable Scene Page Schematic](/docs/plans/044_scene_page_generator.md) | done | [Evidence](/docs/engineering-records/044_scene_page_generator.md) |
| [Demo Catalog Thumbnails](/docs/plans/045_demo_catalog_thumbnails.md) | archived | [Evidence](/docs/engineering-records/045_demo_catalog_thumbnails.md) |
| [Shared Cell-Planet Worker Pipeline](/docs/plans/046_cell_planet_shared_worker_pipeline.md) | in_progress | [Evidence](/docs/engineering-records/046_cell_planet_shared_worker_pipeline.md) |
| [Terrain View Culling and Rotation Churn](/docs/plans/047_terrain_view_culling_and_rotation_churn.md) | done | [Evidence](/docs/engineering-records/047_terrain_view_culling_and_rotation_churn.md) |
| [Agent Telemetry Sections](/docs/plans/048_agent_telemetry_sections.md) | done | [Evidence](/docs/engineering-records/048_agent_telemetry_sections.md) |
| [Morphing Planet Atmosphere](/docs/plans/049_morphing_planet_atmosphere.md) | planned | [Evidence](/docs/engineering-records/049_morphing_planet_atmosphere.md) |
| [TSL Planet Surface Material](/docs/plans/050_tsl_planet_surface_material.md) | planned (do first) | [Evidence](/docs/engineering-records/050_tsl_planet_surface_material.md) |
| [Cloud Volumes](/docs/plans/051_cloud_volumes.md) | in progress | [Evidence](/docs/engineering-records/051_cloud_volumes.md) |
| [Page Test Sessions and Performance Comparison](/docs/plans/052_page_test_sessions_and_performance_comparison.md) | bounded cloud-runner extraction; measurement gates remain open | [Evidence](/docs/engineering-records/052_page_test_sessions_and_performance_comparison.md) |
| [Procedural Creature Animation](/docs/plans/053_procedural_creature_animation.md) | planned | [Evidence](/docs/engineering-records/053_procedural_creature_animation.md) |
| [Stylized Illustrative Planet & Scene Rendering](/docs/plans/054_stylized_illustrative_rendering.md) | planned | [Evidence](/docs/engineering-records/054_stylized_illustrative_rendering.md) |
| [Planet Shape System](/docs/plans/055_planet_shape_system.md) | planned (Phase 0 next) | [Evidence](/docs/engineering-records/055_planet_shape_system.md) |
| [WebGPURenderer as the Default Renderer](/docs/plans/056_webgpu_default_renderer.md) | draft (owner review, then Phases 0 and 2) | [Evidence](/docs/engineering-records/056_webgpu_default_renderer.md) |
| [Test Results Page and Case Thumbnails](/docs/plans/058_test_results_page_and_thumbnails.md) | built, pending owner visual review | [Evidence](/docs/engineering-records/058_test_results_page_and_thumbnails.md) |
| [LOD Surface Core for Water and Terrain](/docs/plans/059_lod_surface_core.md) | M1 built; RTX 3080 v2: 0 crack px, GPU p95 under 0.3 ms, selection CPU p95 0.2 ms zooming (at budget); jitter and AMD runs open; chunk B (baked texture height source) built, 92 specs, 0 crack px on the AMD iGPU; chunk C (terrain suite `lod-surface-terrain` v1, cell planet and cliff sources, faster bake) built, 117 specs, RTX 3080 run: 0 crack px, GPU p95 at most 0.27 ms; visual review open; split/merge hysteresis and sweep cases built (baseline v3, terrain v2, 138 specs); RTX run: no effect at the 1,024-leaf cap; budget hysteresis built (baseline v4, terrain v3, 142 specs); RTX rerun: on-screen changes down 21–32%, 0 crack px; noise matrix: headless counts and GPU timings unaffected by owner load or a game (a game doubles frame interval), headless about 10% fewer changes than headed; owner saw no jitter; next: step 3b, biome-mix source and a triangle budget | [Evidence](/docs/engineering-records/059_lod_surface_core.md) |
| [Testing Entry for CPU Performance Work](/docs/plans/060_testing_cpu_performance.md) | built, not released | [Evidence](/docs/engineering-records/060_testing_cpu_performance.md) |
| [Test Runner Batch Runs and a Deterministic Stop Rule](/docs/plans/061_test_runner_batch_and_stop_rule.md) | proposal, not started | [Evidence](/docs/engineering-records/061_test_runner_batch_and_stop_rule.md) |
| [Impostor Baker Testing](/docs/plans/062_impostor_baker_testing.md) | diagnostic sweep recorded; performance/visual acceptance pending | [Evidence](/docs/engineering-records/062_impostor_baker_testing.md) |
| [Planet Surface Detail LOD](/docs/plans/063_planet_surface_detail_lod.md) | spike S1: Q2 passed, Q1/Q3 revised + rocks (owner to re-judge), Q4/Q5 open | [Evidence](/docs/engineering-records/063_planet_surface_detail_lod.md) |
| [Engine Docs Ship With Entry Points](/docs/plans/064_engine_docs_ship_with_entry_points.md) | built; acknowledgement and missing guides open | [Evidence](/docs/engineering-records/064_engine_docs_ship_with_entry_points.md) |
| [Composite Cell Planet on WebGPURenderer](/docs/plans/065_composite_cell_planet.md) | draft, nothing built; owner review of D1–D7 | [Evidence](/docs/engineering-records/065_composite_cell_planet.md) |
| [Engineering Records and Development Map](/docs/plans/066_engineering_records_and_development_map.md) | M1/M2 complete; map viewer planned | [ER 066](/docs/engineering-records/066_engineering_records_and_development_map.md) |
| [Test Cost Breakdown and Budget View](/docs/plans/067_test-cost-breakdown.md) | planned | [ER 067](/docs/engineering-records/067_test-cost-breakdown.md) |
| [Procedural shape verification](/docs/plans/068_procedural-shape-verification.md) | planned | [ER 068](/docs/engineering-records/068_procedural-shape-verification.md) |
| [Remove Takram integration from the engine](/docs/plans/069_remove-takram.md) | planned | [ER 069](/docs/engineering-records/069_remove-takram.md) |
| [Capsule Doodle Space Cats](/docs/plans/070_capsule-doodle-space-cats.md) | planned | [ER 070](/docs/engineering-records/070_capsule-doodle-space-cats.md) |
| [Triangular CLI and Consensus Reviews](/docs/plans/071_triangular-cli-consensus-reviews.md) | planned | [ER 071](/docs/engineering-records/071_triangular-cli-consensus-reviews.md) |
| [Optional test video recordings](/docs/plans/072_testing-video-recordings.md) | complete | [ER 072](/docs/engineering-records/072_testing-video-recordings.md) |
| [Visual verification evidence and retention](/docs/plans/073_visual-verification-evidence-retention.md) | planned | [ER 073](/docs/engineering-records/073_visual-verification-evidence-retention.md) |
| [Procedural character studio](/docs/plans/074_procedural-character-studio.md) | planned | [ER 074](/docs/engineering-records/074_procedural-character-studio.md) |
| [Claude-specific coding approach: Haiku builds, Opus decides](/docs/plans/075_claude-coding-approach.md) | planned | [ER 075](/docs/engineering-records/075_claude-coding-approach.md) |
| [Soft-body parity lab (official Jolt examples)](/docs/plans/076_soft-body-parity-lab.md) | planned | [ER 076](/docs/engineering-records/076_soft-body-parity-lab.md) |
| [Jolt physics for flat, sphere and cylinder worlds](/docs/plans/077_jolt-world-shapes.md) | planned | [ER 077](/docs/engineering-records/077_jolt-world-shapes.md) |
| [Multi-atmosphere solar-system support](/docs/plans/078_multi-atmosphere-solar-system.md) | planned | [ER 078](/docs/engineering-records/078_multi-atmosphere-solar-system.md) |
| [Playable Capsule Human Sandbox](/docs/plans/079_playable-capsule-human-sandbox.md) | planned | [ER 079](/docs/engineering-records/079_playable-capsule-human-sandbox.md) |
| [LOD Water](/docs/plans/080_lod-water.md) | planned | [ER 080](/docs/engineering-records/080_lod-water.md) |
| [Body tint for meshes in atmosphere](/docs/plans/081_body-tint.md) | planned | [ER 081](/docs/engineering-records/081_body-tint.md) |
| [Fast Cross-Repo Library Development and Sync](/docs/plans/082_fast-library-sync.md) | in_progress | [ER 082](/docs/engineering-records/082_fast-library-sync.md) |
| [Addressable Visual Evidence and Shot Plans](/docs/plans/083_addressable-visual-evidence.md) | planned | [ER 083](/docs/engineering-records/083_addressable-visual-evidence.md) |
| [Cat Space Program: Operation Moon Boop](/docs/plans/084_cat-space-program.md) | implemented-review-pending | [ER 084](/docs/engineering-records/084_cat-space-program.md) |
| [Moon Boop cat care and treat guns](/docs/plans/085_moon-boop-cat-care.md) | implemented; owner review pending | [ER 085](/docs/engineering-records/085_moon-boop-cat-care.md) |
| [Island crowd navigation](/docs/plans/086_island-crowd-navigation.md) | planned | [ER 086](/docs/engineering-records/086_island-crowd-navigation.md) |
| [Multi-turn consensus conversations](/docs/plans/087_multi-turn-consensus-conversations.md) | planned | [ER 087](/docs/engineering-records/087_multi-turn-consensus-conversations.md) |
| [Concept reference fitting](/docs/plans/088_concept-reference-fitting.md) | planned | [ER 088](/docs/engineering-records/088_concept-reference-fitting.md) |
| [Parametric catch tower asset](/docs/plans/090_parametric-catch-tower.md) | done | [ER 090](/docs/engineering-records/090_parametric-catch-tower.md) |
| [Background-safe offline frame export](/docs/plans/091_offline-frame-export.md) | planned | [ER 091](/docs/engineering-records/091_offline-frame-export.md) |
| [Agent tools bridge](/docs/plans/092_agent-tools-bridge.md) | planned | [ER 092](/docs/engineering-records/092_agent-tools-bridge.md) |
| [Ribcage lab: consumer-side rocket filming](/docs/plans/093_ribcage-lab.md) | planned | [ER 093](/docs/engineering-records/093_ribcage-lab.md) |
| [Planet Showcase](/docs/plans/094_planet-showcase.md) | planned | [ER 094](/docs/engineering-records/094_planet-showcase.md) |
| [DemoKit camera moves and tracking in Moon Boop](/docs/plans/095_demo-kit-moon-boop.md) | done | [ER 095](/docs/engineering-records/095_demo-kit-moon-boop.md) |
| [Parametric capsule kitty study](/docs/plans/096_capsule-kitty.md) | done | [ER 096](/docs/engineering-records/096_capsule-kitty.md) |
| [Occlusion-aware demo cameras](/docs/plans/097_demo-camera-visibility.md) | done | [ER 097](/docs/engineering-records/097_demo-camera-visibility.md) |
| [Forecast camera visibility and composition](/docs/plans/098_forecast-camera.md) | done | [ER 098](/docs/engineering-records/098_forecast-camera.md) |
| [Live camera tracking in Moon Boop](/docs/plans/099_live-camera.md) | done | [ER 099](/docs/engineering-records/099_live-camera.md) |
| [Preferred cinematic follow camera](/docs/plans/100_preferred-camera.md) | done | [ER 100](/docs/engineering-records/100_preferred-camera.md) |
| [Capsule human silhouette study](/docs/plans/101_capsule-human-silhouette.md) | planned | [ER 101](/docs/engineering-records/101_capsule-human-silhouette.md) |
| [Reliable agent runs and visual comparisons](/docs/plans/102_agent-test-reliability.md) | in progress | [ER 102](/docs/engineering-records/102_agent-test-reliability.md) |
| [Centripetal Catmull-Rom splines](/docs/plans/103_catmull-rom-splines.md) | planned | [ER 103](/docs/engineering-records/103_catmull-rom-splines.md) |
| [Cylindrical coastline and planning view](/docs/plans/104_cylinder-coast.md) | planned | [ER 104](/docs/engineering-records/104_cylinder-coast.md) |
| [Engine code reduction](/docs/plans/105_engine-code-reduction.md) | archived | [ER 105](/docs/engineering-records/105_engine-code-reduction.md) |
| [Presence](/docs/plans/106_presence.md) | planned | [ER 106](/docs/engineering-records/106_presence.md) |
| [Body-specific planetary geology](/docs/plans/107_body-geology.md) | in progress | [ER 107](/docs/engineering-records/107_body-geology.md) |
| [Entry point and example page cleanup](/docs/plans/109_entry-point-cleanup.md) | in progress | [ER 109](/docs/engineering-records/109_entry-point-cleanup.md) |

Convention: [Plans and Engineering Records](/docs/plans-and-runbooks.md).
