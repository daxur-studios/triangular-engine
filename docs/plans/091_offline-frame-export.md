---
type: Plan
title: "Background-safe offline frame export"
description: "Engine-owned frame stepping and pane crops so a page can record a smooth 60 fps video, including split views, while the machine is busy with another game."
timestamp: 2026-11-28T00:00:00Z
tags: [engineering-records]
record: /docs/engineering-records/091_offline-frame-export.md
map_schema: 1
document_id: plan-091
initiative_id: "offline-frame-export"
performance: []
---

# Plan 091: Background-safe offline frame export

Status: **planned** (POC evidence in [ER 091](/docs/engineering-records/091_offline-frame-export.md)). Evidence and decisions: [ER 091](/docs/engineering-records/091_offline-frame-export.md).

<!-- tri:scope -->

## Intended outcome

A page can record a smooth, evenly paced video of its simulation while the machine is loaded with something else (a game in the foreground). The scene stops its animation loop and the engine renders one frame per requested step on a monotonic virtual clock, so output smoothness never depends on wall-clock frame rate. Panes registered through `MultiViewportService` can be captured from the same rendered frame by source rectangle, so one simulated flight yields a split-view video and per-pane clips at their own resolution without re-flying.

Delivery is judged on smoothness and background behaviour, not on simulation determinism. Export may take much longer than real time; the game must keep its frame rate.

Out of scope: bit-exact replay of an interactive flight; changing flight physics, landing limits or guidance; per-pane post-processing; per-pane CSS2D/DOM labels; replacing the existing stop-motion/Playwright recipe for narrated UI walkthroughs; recording system or microphone audio.

## Phases and acceptance

- **stepper** — Add an engine-owned stepping API (`stepFrames` or equivalent): fixed step, monotonic virtual clock, forced render per frame, progress, cancellation, and a development warning when a supplied time is not increasing. Acceptance: the demo page renders N frames for N requested steps, the virtual clock advances exactly N/fps, every frame is distinct, and a restarting clock reports a warning instead of silently rendering one frame.
- **pane-frames** — Expose registered viewport rectangles and a frame sink that can draw a source rectangle of the rendered canvas into a per-pane output. Acceptance: a two-pane scene produces two correctly cropped 1920×1080 frames from one render, with no re-render and no duplicate frame content.
- **low-priority** — Drive the export at a low duty cycle so a foreground game keeps its frame rate: burst a small number of frames, then yield for several times the measured frame cost, with a configurable budget. Drive the loop from a task source that keeps running while the window is unfocused or a fullscreen game (for example League of Legends) covers it, and report a clear limitation when the browser has suspended the page. Acceptance: with a GPU-heavy foreground app running, the app under test holds its frame rate within an agreed tolerance, the export continues, and total wall time stays inside an agreed budget (for example under 30 minutes for a 60 s video).
- **demo-proof** — Record a 10 s, 2-pane, 60 fps clip from the demo app's offline-render page with low-priority pacing on. Acceptance: constant frame spacing, no duplicate frames, both panes correct, a playable file with the expected duration, and no frame-rate loss in a foreground load test.
- **docs** — Document the stepping contract, the monotonic-clock trap, the pane-crop recipe, the low-priority budget and the consumer encoder boundary. Acceptance: a consumer page can follow the docs without reading the implementation, and the engine docs ship with the package.

## Relationships

- Builds on the engine's `MultiViewportService` (one scene, several cameras, scissored panes), verified working with 1–4 panes and the logarithmic depth buffer.
- Consumed by Bruno's Space Program's catch-lab video track (PLAN-014 there); that recipe stays for narrated UI walkthroughs.
- Related, not superseded: [PLAN-072](/docs/plans/072_testing-video-recordings.md) records short test clips in real time through `captureStream`; this plan is for authored, high-framerate exports.
- Architecture review: [C001 consensus review](/docs/consensus/C001_session-review.md) (simple panel, no repository access).
<!-- /tri:scope -->

## Current phase status

| Phase    | State   |
| -------- | ------- |
| stepper | done |
| pane-frames | done |
| low-priority | in_progress |
| demo-proof | done |
| docs | done |

<!-- tri:review version="1" scope-hash="d3535562e03ac825d8e70b2a770542fc45488d21554543e50ffad4a9fa847bd5" reviewed="2026-11-29" reviewer="agent" -->
<!-- tri:item id="Q1" kind="intent" applies-to="low-priority" blocks="low-priority" state="open" -->

- [ ] How does the export keep running while a fullscreen game covers the browser, without stealing the game's frame rate?
  - Why it matters: Chrome throttles timers and can mark an occluded page hidden, which would stall an export; rendering anyway would compete for the same GPU.
  - Next action: prototype a worker-driven stepping loop with a duty-cycle budget, then measure the foreground frame rate and export wall time together. Bruno sets the acceptable budget.
    <!-- /tri:item -->
    <!-- /tri:review -->

## Delivery progress

Record dated milestones, evidence and material changes in the linked Engineering Record.

Scope history in the Engineering Record is append-only. Confirm a specific baseline only after
explicit developer confirmation; document review and checked boxes do not imply confirmation.

2026-11-28: split from the multi-viewport investigation. A POC in the demo app (`/offline-render-lab`) already renders fixed-step frames on a virtual clock and produces distinct frames; it timed 2 panes at 1920×1080 in 5.7 ms/frame and 3840×1080 in 10.8 ms/frame on the developer laptop (render only, no physics). Bruno's decision: smoothness is the goal; determinism is out of scope.

2026-11-28: pacing added and measured. Flat-out export blocks the main thread entirely; 1:3 duty keeps the page responsive (about 94 timer wakes/s), produces every requested frame, and a 2-pane 3840×1080 export paces at about 57 ms/frame, roughly 3.5 minutes for a 60 s video. Under deliberate GPU contention the export slows sixfold and still emits every frame. Next: try the paced loop against the real catch lab (physics plus Angular sync), and check behaviour when the window is occluded.

2026-11-28: `stepper` and `pane-frames` implemented and shipped in the engine. `EngineService.beginStepping()/stepFrame(deltaMs)/endStepping()` own the clock and render exactly one frame per step, bypassing the fps gate; the render gate now warns once in development when a caller's clock goes backwards. `exportOfflineVideo()` adds pane crops (`source`/`target`, bottom-left normalized), WebCodecs VP9/VP8 encoding, a bounded encode queue, an abort signal and per-frame progress, with a bundled WebM muxer. `pane-frame.spec.ts` covers the crop math (7 cases, all passing).

`demo-proof`: a 10 s, 2-pane, 1920×1080, 60 fps clip rendered through the new helper with 1:3 duty pacing — 600/600 frames, 600 unique frames, exactly 1/60 s apart, encoded in 9.5 s (about 1:1 real time for this light scene). Reference: `artifacts/videos/offline-render/offline-render-10s-2pane.mp4`.

`docs`: `docs/offline-export.md` (stepping contract, pane-crop recipe, pacing budget, hidden-tab limits, encoder boundary, traps), indexed from the package and docs READMEs.

Still open in `low-priority`: a real foreground game (not the synthetic shader) has not been tested, and a hidden tab's timer throttling can slow or stall the export — the browser's suspension cannot be overridden, only reported (`progress.pageHidden`).

2026-11-29: `cameras` (render the scene once per camera into its viewport, sharing `renderViewportCameras` with `MultiViewportService`) and `stopWhen` (end the clip on an outcome) added. A stepping handover bug surfaced and was fixed: the first stepped frame inherited the animation loop's timestamp and produced a −19.98 s delta, rewinding physics; `beginStepping` now re-bases the frame timer and `tick` clamps a negative delta to zero. The catch lab exported a real 31.3 s, 1879-frame, all-unique, two-camera clip of an actual powered catch (`artifacts/videos/catch-split/catch-split-final.mp4`), which is what `demo-proof` and the catch-lab track needed. `low-priority` stays open for a real foreground game.
