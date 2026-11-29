---
type: EngineeringRecord
title: "Background-safe offline frame export"
description: "Dated decisions, findings and evidence for background-safe offline frame export and split-view captures."
timestamp: 2026-11-28T00:00:00Z
tags: [engineering-records]
record_id: er-091
scope_history_schema: 1
plans:
  - /docs/plans/091_offline-frame-export.md
performance: []
---

# Engineering Record 091: Background-safe offline frame export

Plan: [PLAN-091](/docs/plans/091_offline-frame-export.md).

## 2026-11-28 — Starting

**Goal.** Let a page export a smooth, evenly paced 60 fps video of its own simulation, including a split view of the same flight, without the output depending on the machine's real-time frame rate.

**Open decisions and assumptions.** See the current scoped review in [the plan](/docs/plans/091_offline-frame-export.md).

**Checks.** Record commands and observable outcomes. Keep functional, performance and human visual evidence distinct.

## History

Append dated findings, decisions, scope changes and verification. Do not erase earlier outcomes when a plan is superseded.

## 2026-11-28 — Why, and the POC that shaped it

BSP's catch lab is recorded in real time with Playwright/CDP (`@daxur-studios/stop-motion-ui`), which samples the composited browser viewport at up to 30 fps and cannot crop. On this machine the lab at one pane measures 23.1 ms per frame, of which 11.3 ms is physics, so it already misses 60 fps before a second pane is added; capture therefore duplicates frames and stutters. Bruno wants one simulation shown from the booster and from the pad at once, smooth enough to review on a phone, and he wants to keep playing a game while the export runs — a slower export is acceptable, a laggy video is not.

**POC.** Added the demo page `/offline-render-lab` (`projects/demo-app/src/app/pages/offline-render-lab/`). The scene renders with `[renderOnlyWhenThisIsTriggered]`, so the engine's animation loop never runs. A measurement loop advances a monotonic virtual clock by 1/60 s per step and calls the engine's public `tick(virtualMs)`; each tick runs `tick$`, `lateUpdate$` and `beforeRender$` and draws. A one-pixel `readPixels` follows each frame so the timing includes the GPU rather than just submission. Load stand-in: a 270k-triangle sphere, a shadow-casting directional light, and 1–4 panes.

| Canvas | 1 pane | 2 panes | 4 panes |
|---|---|---|---|
| 1920×1080 | 4.1 ms | 5.7 ms | 6.0 ms |
| 3840×1080 | 6.7 ms | 10.8 ms | 11.8 ms |

Sixty requested frames produced sixty renders, the virtual clock advanced exactly 1.000 s, and a canvas hash changed on every frame, so the frames are real rather than duplicated. Export ran faster than real time for this load.

**Bug found (real, in the engine).** `EngineService.render` renders only when `time - lastRenderTime >= fpsLimitInterval` and has no guard for a decreasing time. A page that restarts its virtual clock therefore renders 1 frame out of 60 and sees a plausible-looking 0.4 ms/frame. The stepper phase must own the clock and the engine should warn in development instead of skipping silently.

**Load caveat.** The POC contains no physics and no per-frame Angular change detection, so its numbers are a floor for the real lab. The lab's 11.3 ms of physics is paid once per stepped frame regardless of pane count; only the render portion grows with panes.

## 2026-11-28 — Low-priority pacing POC

Added pacing to the same page: after each rendered frame the loop yields on a dedicated-worker timer for `(pacing - 1)` times the measured frame cost, so the period stays at a fixed multiple of the work. A `setInterval(0)` probe counts how often the main thread gets a turn during the export, and a heavy fragment shader (640×360, 800-iteration loop) can be drawn 0, 4 or 16 times per pause as a stand-in for a game sharing the GPU. Same load scene, two panes.

| Run | Work ms/frame | Period ms/frame | Wall | Main-thread ticks/s | Frames |
|---|---|---|---|---|---|
| Flat out, 1920×1080 | 4.9 | 4.9 | 0.29 s | 0 (blocked) | 60/60 |
| 1:3 duty, 1920×1080 | 6.1 | 32.6 | 1.96 s | 94 | 60/60 |
| 1:3 duty + 16 heavy GPU draws per pause | 46.4 | 193 | 11.6 s | 65 | 60/60 |
| 1:3 duty, 3840×1080 | 11.7 | 57.0 | 1.71 s | 64 | 30/30 |

Findings:

- Flat out blocks the page completely: the probe recorded zero timer ticks. Any page-level work, and any other rendering in the same tab, stops for the whole export. Pacing is required, not optional, for an export that runs while someone uses the machine.
- Pacing keeps the main thread available (about 94 wakes/s at 1:3) while still producing every requested frame.
- Under deliberate GPU contention the export's work per frame grows from 6.1 ms to 46.4 ms, and the export takes 6× longer, but the frame count and spacing are unchanged. Slowdown is the intended behaviour; smoothness is preserved.
- Two panes at 3840×1080 with 1:3 duty pace at about 57 ms per frame, so a 60 s video is roughly 3.5 minutes of wall time for this scene. Adding the lab's 11 ms of physics and its Angular sync should stay around 5 minutes.
- The browser used by the agent throttled `requestAnimationFrame` to about 1 Hz while its window was unfocused, so a live "foreground FPS" reading was not usable. GPU contention was therefore applied synchronously inside the pause window instead; the main-thread probe is timer-based and unaffected by that throttling.

Not checked: whether the page keeps exporting when a fullscreen game occludes the browser (Chrome visibility throttling), and the effect on a real foreground game rather than the synthetic shader.

## 2026-11-28 — Decision: smoothness, not determinism

Bruno's decision: the target is smooth video, not a bit-exact reproduction of an interactive flight. The catch lab is not a precision simulation, and a fixed 1/60 s step is acceptable. This removes the panel's strongest disagreement from scope: there is no requirement to share a fixed-step accumulator with interactive flight, and no tolerance-gated comparison against a live run. Trace replay is not needed.

The remaining hard requirement is low priority: the export must keep running while a GPU-heavy game is in the foreground, taking longer as needed, and must not cost the game its frame rate.

## 2026-11-28 — Architecture review

[C001 consensus review](/docs/consensus/C001_session-review.md), simple panel, four calls, no repository access. All four chose offline frame stepping over real-time capture, and all four chose rendering once per step with per-pane source-rect crops. They split on determinism, which Bruno has since put out of scope. Their shared risks remain relevant: bounded encoder queue, 4K frame memory, Angular change detection inside every manual tick, and wall-clock reads in physics or the autopilot.

## 2026-11-28 — Implementation in the engine

The stepping API ships on `EngineService`:

- `beginStepping(startMs = 0)` stops the animation loop, resets the render gate and starts a caller-owned clock.
- `stepFrame(deltaMs)` advances that clock and runs the whole frame pipeline once. It always renders: the fps limit and the render gate are bypassed while stepping, so "N steps" means N frames.
- `endStepping()` leaves the loop stopped; `isStepping` reports the state.

The decreasing-clock trap is closed defensively: dev mode warns once when a caller-supplied `time` is lower than the last render, and names `beginStepping`/`stepFrame` as the fix. The POC page no longer owns a virtual clock.

The export helper (`features/offline-export/`) adds:

- `panePixelRect` / `paneDrawRects` / `panesForViewports` — normalized bottom-left viewport rectangles to whole-pixel source/target rectangles. Edges are rounded, not widths, so adjacent panes share an exact boundary at odd canvas sizes. Seven unit tests, passing.
- `exportOfflineVideo(engine, options)` — steps, copies the canvas (or panes) into an output frame before any `await` (the WebGL buffer is not preserved), runs an optional 2D overlay, encodes with WebCodecs, reports progress with ETA, honours an `AbortSignal`, and sleeps on a dedicated-worker timer for the `pacing` duty cycle.
- Encoder boundary: the helper owns VP9/VP8 selection, a bounded encode queue and a bundled WebM muxer, so a scene produces a file with no other dependency. A consumer that needs MP4, hardware encoders or audio drives `beginStepping`/`stepFrame` and brings its own encoder; the stepping API has none.

## 2026-11-28 — Demo proof: 10 s, 2 panes, 60 fps

Export through the new helper on `/offline-render-lab`, split layout, 1920×1080, 1:3 duty pacing:

| Measurement | Value |
|---|---|
| Frames | 600/600 requested, 600 encoded |
| Unique frames (framemd5) | 600 of 600 |
| Frame spacing | exactly 1/60 s; last frame at 9.983 s |
| Duration / size | 10.000 s, 2.7 MB WebM (3 Mbps) |
| Export wall time | 9.5 s (about 1:1 real time for this light scene) |
| Work per frame | 1.4 ms (render + copy + encode submit, no GPU flush) |

`artifacts/videos/offline-render/offline-render-10s-2pane.mp4` (also `.webm`) is the file; both panes show different cameras from the one stepped simulation, and the overlay marks the pane and frame.

Notes:

- At this scene's cost, a 1:3 duty cycle is dominated by the sleep, not the work, so the period lands near 16 ms and the export runs at real time. A heavier scene (the catch lab's ~23 ms CPU frame) scales the period with its work instead.
- The agent's browser file capture failed for downloads above roughly 5 MB (6.7 MB at 8 Mbps failed twice, 3.3 MB succeeded), so the proof was encoded at 3 Mbps. That is a capture-harness limit, not an export limit; a normal browser download of the 6.7 MB file is the same path that already worked earlier.

## 2026-11-29 — Camera panes, and a stepping handover bug

- `exportOfflineVideo` accepts `cameras` now: the scene is rendered once per camera into that camera's viewport (through `renderViewportCameras`, the same function `MultiViewportService` uses), so a page can export a split view without holding one on screen. `stopWhen` ends the clip on an outcome instead of a fixed frame count.
- **Real engine bug, found by the catch lab.** `beginStepping()` reset the render gate but not the frame timer, so the first stepped frame measured the gap since the animation loop's last frame: a delta of −19.98 s in the observed run. Physics and `elapsedTime$` rewound, and a 5 s export moved the world by nothing — the video looked like a frozen simulation. Fixed twice over: `beginStepping` re-bases `timer` on the caller's clock, and `tick` clamps `rawDelta` at 0 now, so time cannot step backwards even if a caller supplies a lower clock.
- The demo page never hit it because that scene never starts the animation loop; any page that does will.

## 2026-11-29 — Catch lab proof: real flight, two cameras

`window.catchLab.exportVideo()` on `/examples/virtual-catch-lab` (`falling-150m`: 4 km up, falling 120 m/s, 150 m off the tower), 2 panes (booster chase, pad-side wide), 1:3 duty pacing:

| Measurement | Value |
|---|---|
| Frames | 1879 encoded, 1879 unique |
| Duration / size | 31.3 s, 3.6 MB WebM (1.2 Mbps) |
| Output | 1476×1050, 60 fps |
| Wall time | about 2 minutes (includes the live wait before the export) |
| End | catch at height 0; the clip stops 0.6 s later |
| Flight | the real autopilot, real Jolt physics, real part poses |

`artifacts/videos/catch-split/catch-split-final.mp4`. The booster pane shows the hull from behind with the catch arms ahead; the pad pane holds the tower and the whole descent. Overlay text (pane name, height and fall speed, guidance phase) is drawn per frame in 2D, because DOM/CSS2D HUDs are not in the canvas.

Two constraints the recipe must respect: the export forces 1× game speed (a warp step would multiply every stepped frame), and the encode holds all packets in memory, so long clips cost about 1 MB per second at 8 Mbps.

## 2026-11-28 — Open technical questions

- **Occlusion and throttling.** A fullscreen game can make the browser page hidden or occluded, and Chrome throttles timers then. The export loop needs a task source that survives that, or a clearly reported limitation.
- **GPU contention.** Frames rendered at a low duty cycle still occupy the GPU. The pacing budget must be measured against a foreground game, not guessed.
- **Encoder ownership.** The engine can deliver frames and pane rectangles; encoding and muxing stay with the consumer (BSP already has a working WebCodecs MP4/WebM muxer) unless the demo app needs its own.

## Scope history

<!-- tri:scope-history -->
<!-- tri:scope-baseline state="unconfirmed" -->
<!-- /tri:scope-baseline -->
<!-- /tri:scope-history -->
