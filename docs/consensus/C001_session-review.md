---
type: ConsensusReview
consensus_id: C001
consensus_key: session-review-1
title: "Session consensus review"
created: 2026-11-28
brief_sha256: "acae720e1330314a4f777d3f1aa5a1750bce3ff80fe38ddc96b29aa898699447"
status: round-1
outcome: pending
---

# Consensus Review C001: Session consensus review

Agent recommendations are advisory; the developer decision is separate.

## Shared brief

<!-- tri:consensus-brief -->

# Brief: offline ("Blender-like") frame export for the Triangular engine, with split-view panes

Frozen 2026-11-28. Do not assume repository access; everything needed is below.

## Context

Triangular is an Angular + Three.js game/app engine (`triangular-engine`) used by Bruno's Space Program (BSP), a rocket sim. BSP's "virtual catch lab" page flies a full-scale booster from 40 km into a tower catch, using Jolt physics stepped from the engine's `tick$` Observable, plus an autopilot, and it is recorded to narrated MP4s for review on a phone.

The engine already has a `MultiViewportService`: one scene rendered once per registered camera into a scissored rectangle of the same canvas. It works today (verified live: 1, 2, 3 and 4 panes, each with its own camera and aspect ratio, with the engine's optional logarithmic depth buffer on). Limitations: no post-processing (EffectComposer and the viewport pipeline both claim the single render-pipeline slot, so one throws), CSS2D/CSS3D and DOM HUD render once for one camera, and shadow maps re-render per pane.

## Problem

The catch lab's videos are captured in real time with Playwright/CDP screencasting (`@daxur-studios/stop-motion-ui`), which records the browser viewport at up to 30 fps and cannot crop. Live measurements of the lab at one pane: 46 draw calls, 267.5k triangles, **23.1 ms CPU frame, of which 11.3 ms is physics** (~43 fps uncapped). So it cannot reach 60 fps in real time even before adding a second pane, and capture visibly stutters. Bruno wants a recording mode where we see the booster's own view and the tower/pad view at the same time, smoothly at 60 fps.

## POC already run (engine demo app, page `/offline-render-lab`)

The scene's render loop is stopped. Each frame advances the simulation on a monotonic virtual clock by exactly 1/60 s and calls the engine's public `tick(virtualMs)`, which runs `tick$` (physics/animation), `lateUpdate$`, `beforeRender$`, then draws. A GPU flush (`readPixels` 1 px) follows each frame so timings are real. Scene: 270k-triangle sphere, shadow-casting directional light, 1–4 panes.

Measured on the developer's laptop (desktop Chromium): 1920x1080 — 1 pane 4.1 ms, 2 panes 5.7 ms, 4 panes 6.0 ms per frame. 3840x1080 — 1 pane 6.7 ms, 2 panes 10.8 ms, 4 panes 11.8 ms per frame. 60/60 frames rendered, virtual clock advanced exactly 1.000 s per 60 frames, and a canvas hash changed on every frame (frames are real, not duplicated).

A trap was found: `EngineService.render` compares the supplied frame time with the last render time and silently skips the render when the new time is lower, so a page that restarts its virtual clock renders 1 frame out of 60 and reports a fake 0.4 ms/frame.

## Options considered

A. Real-time CDP capture (today). Cheap, but stutter, 30 fps cap, no crop, one camera.
B. Slow the simulation (0.5x) then speed the footage up 2x, capturing in real time. Needs no engine change, but only helps if the renderer can keep up per frame; adds wall time; no crop; no narration on accelerated segments.
C. Offline frame stepping (the POC). Loop stopped, fixed 1/60 s virtual step, one render per frame, capture each frame into a canvas and encode with WebCodecs; each pane is a source rect of the same frame, so split panes and per-pane crops come free and no flight is re-flown. Wall time is irrelevant; export is roughly 1.5–2x real time for this load.
D. Trace replay: record vessel poses, re-render later from the trace (as another BSP page already does for a landing race). Most deterministic, but needs a second representation of the flight.

## Proposed design (subject to critique)

1. An engine helper that owns the virtual clock and steps N frames at a fixed rate: `stepFrames({ fps, frames, render })`, with optional pacing (sleep between batches) so a background export does not peg the machine, and a dev warning when a supplied time is not monotonic.
2. Pane-aware capture: for each pane, draw the same rendered canvas into an export canvas using a source rectangle (normalized viewport rect), then hand it to the encoder.
3. In BSP, a catch-lab `?recording=1` export mode: 2 panes (camera at the booster looking at the catch point; pad-side static camera showing booster and tower), one stepped flight, encoded at 60 fps. Narration/captions added outside the 3D frames.

## Questions

1. Is offline frame stepping the right architecture for this, or is trace replay (D) or a real-time variant (B) better despite its limits? What would change your answer?
2. Does stepping a live physics simulation (Jolt) with a fixed 1/60 s delta on a virtual clock risk differing from the interactive flight, and how should that risk be bounded or tested (e.g. replay the same seed/case, compare the seven landing limits)?
3. Where should the export live: a generic engine service (clock + pane crops + encoder) or page-specific code? What belongs in the engine's public API?
4. Split view: render all panes in one canvas then crop per pane, or render each pane separately at its own resolution from the same stepped simulation (several encodes)? Consider quality, memory, and the recorder overlay/caption problem.
5. What are the biggest correctness and performance risks we have missed (GPU readback and WebCodecs backpressure, 4K memory, Angular per-frame change detection inside each manual tick, shadow maps per pane, audio sync, long flights)?
6. What should the POC's success criteria be before this is worth promoting into a real feature?

Answer concretely, in at most 400 words. State a clear recommendation and the strongest counter-argument to it.

<!-- /tri:consensus-brief -->

## Round 1

<!-- tri:consensus-round round="1" -->

<!-- tri:consensus-response round="1" participant="codex-gpt-6-luna" model="GPT-6-Luna%20(gpt-6-luna%3B%20effort%3Dhigh)" -->
### codex-gpt-6-luna (GPT-6-Luna (gpt-6-luna; effort=high)) — 2026-11-28

**codex-gpt-6-luna — Round 1**

**Recommendation:** Use offline frame stepping for the catch-lab export. The brief reports 60 distinct frames rendered at fixed virtual steps, with measured frame times below 1/60 second even at 4K split view. That directly addresses stutter and gives pane crops from one simulation. Keep flight-specific setup and encoding policy in BSP; expose only a small engine stepping API if other pages need it.

**Verified from the brief:** Jolt currently runs from `tick$`; restarting the virtual clock can make `EngineService.render` skip frames; the POC rendered 60/60 frames and the canvas changed each frame. **Assumptions:** the POC’s stepping path matches production Jolt behavior, and the measured laptop performance generalizes enough to make export practical.

Fixed 1/60 steps could diverge from interactive flight if its timestep or scheduling differs. Bound that risk by replaying the same seeded case through both paths and comparing all seven landing limits, key trajectory points, and final state against agreed tolerances.

**Strongest alternative:** Trace replay offers more reproducibility and decouples capture from live physics, but requires a second flight representation. I’d prefer it if seeded fixed-step runs cannot reliably meet landing limits or reproduce the interactive result.

For split view, render once and crop each pane from the shared canvas. This avoids repeating scene rendering; compose captions and recorder UI afterward. Main risks: WebCodecs queue growth, synchronization stalls from GPU readback, high-resolution buffer memory, Angular change detection during manual ticks, per-pane shadow cost, and long-flight audio timing.

**Smallest falsifying spike:** Export one seeded flight at 60 fps with two panes, then compare its seven landing limits and trajectory with the interactive run. Success: same limit pass/fail outcomes within pre-agreed tolerances, 60 unique frames per second of simulated time, and bounded encoder queue. Failure: any outcome changes materially or the queue/memory grows without bound. **Confidence: medium.**

Works now: recommendation and falsification criteria stated.  
Not checked: repository behavior beyond the frozen brief.  
Next: run the seeded comparison spike.

📊 100% main · Independent review complete
<!-- /tri:consensus-response -->

<!-- tri:consensus-response round="1" participant="opencode-opencode-go-deepseek-v4-1-flash" model="DeepSeek%204.1%20Flash%20(Go)%20(opencode-go%2Fdeepseek-v4.1-flash)" -->
### opencode-opencode-go-deepseek-v4-1-flash (DeepSeek 4.1 Flash (Go) (opencode-go/deepseek-v4.1-flash)) — 2026-11-28

**Recommendation:** Option C (offline frame stepping) — but record the per-frame simulation state during the stepped run, so D (trace replay) becomes a free byproduct and a fallback, not a separate system. C and D then differ only in whether you re-step or just re-render; both share the same pane-crop + encoder path. Ship C now, keep the trace as the export's contract.

**Verified vs assumed.** Verified (brief): real-time capture caps ~43 fps, cannot crop; the POC hits 4.1–11.8 ms/frame with 60/60 real frames; `EngineService.render` silently skips non-monotonic time. Assumed: Jolt is near-deterministic under fixed 1/60 stepping; WebCodecs is available in the export Chromium; BSP flight depends only on `tick$` inputs and a seed.

**Why C over B.** B only helps if per-frame render fits the budget; at 2 panes it removes the one thing the POC guarantees (exact virtual time, no wall-clock coupling). B also can't crop or split panes. Change my answer only if the stepped sim provably diverges from interactive flight *and* the trace can't be captured cheaply.

**Split view (Q4).** Render once, crop integer-aligned source rects for two 16:9 panes (3840×1080 → two 1920×1080). This is lossless and avoids N× draw calls and N× shadow passes. Go per-pane render only when panes need different aspect ratios (e.g. a portrait phone pane). Captions/overlay stay outside the 3D frames.

**Determinism (Q2).** Make interactive and offline share one fixed-dt accumulator so it's the same integrator. Bound it: replay seed+inputs twice offline, hash state per frame, require equality; compare the seven landing limits to the interactive run within their tolerances. If contact-solve ordering or sleep thresholds break this, C is a "pretty lie" — that is the strongest counter-argument, and the recorded trace is the mitigation.

**Missed risks (Q5).** `readPixels` stalls → async PBO/`transferToImageBitmap` with a bounded queue and encoder backpressure (`latencyMode:'quality'`); ~33 MB per 4K `VideoFrame`, cap in-flight frames; shadow map is camera-independent — render it once per frame, not per pane; run `tick` outside NgZone; segment long encodings and mux.

**Falsifying spike.** One catch-lab case: 1800 frames interactive vs stepped, same seed/inputs. Success: identical state hash, landing limits within tolerance, output frame count = 1800, wall < 60 s for two 1080p panes, no OOM at 4K. Failure → D.

**Confidence:** high on C/crop, medium on determinism, high on the capture bottleneck.
<!-- /tri:consensus-response -->

<!-- tri:consensus-response round="1" participant="agy-gemini-4-hydrogen" model="Gemini%204%20Hydrogen%20(gemini-4-hydrogen-high%3B%20effort%3Dhigh)" -->
### agy-gemini-4-hydrogen (Gemini 4 Hydrogen (gemini-4-hydrogen-high; effort=high)) — 2026-11-28

**Participant:** `agy-gemini-4-hydrogen`

**Verified Facts vs. Assumptions**
- *Verified (brief):* Live 1-pane catch lab averages 23.1 ms CPU/frame (11.3 ms physics, 267.5k triangles, 46 draw calls); CDP screencasting caps at 30 fps and stutters. POC `/offline-render-lab` proves fixed `1/60 s` `tick(virtualMs)` renders 60/60 unique frames in 5.7 ms (2 panes, 1920×1080) and 10.8 ms (3840×1080). `MultiViewportService` renders 1–4 panes (no post-processing, per-pane shadow maps, single-camera CSS2D/DOM HUD). `EngineService.render` silently skips non-monotonic timestamps.
- *Assumptions:* Jolt/autopilot have no unseeded randomness or wall-clock reads; WebCodecs `VideoEncoder` sustains multi-minute 60 fps streams without VRAM exhaustion.

**Recommendation (Confidence: Medium-High)**
Adopt **Option C (offline fixed-step rendering)**: add a minimal `stepFrames` virtual-clock engine helper (emitting a dev warning/error on non-monotonic time instead of silently skipping) and pair single-canvas `MultiViewportService` with a BSP `?recording=1` exporter that crops panes in 2D/WebCodecs and composites narration/captions outside WebGL.

**Reasoning & Answers**
- **Q1/Q2:** Option C eliminates the 23.1 ms real-time bottleneck and 30 fps CDP ceiling without maintaining a duplicate trace format (D). Fixed `1/60 s` stepping can diverge from variable-dt interactive runs; bound this by driving all sim/autopilot clocks via `virtualMs` and validating the seven landing limits against baseline.
- **Q3:** Keep WebCodecs, muxing, and overlays in BSP/recorder code. Engine owns only deterministic virtual-clock stepping (`stepFrames`, clock-regression guard) and viewport rect queries.
- **Q4:** One multi-pane canvas + source-rect crop beats separate per-pane renders on setup cost and memory, accepting 2× shadow maps while avoiding CSS2D/DOM multi-camera glitches.

**Strongest Alternative & Counter-Argument**
**Option D (trace replay)** decouples 11.3 ms physics from rendering, preserves exact interactive flight telemetry, and enables cheap multi-camera re-renders without re-flying—preferable if fixed-step physics diverges from live catches.

**Material Risks (Q5)**
1. **GPU readback & WebCodecs backpressure:** Drop `readPixels` in export; use `VideoFrame(canvas)` and throttle batches on `encodeQueueSize`.
2. **Angular change detection:** Running `tick()` inside `NgZone` spikes CPU per frame.
3. **Wall-clock leaks** in physics/autopilot, **audio/caption sync drift**, and **3840×1080 VRAM/shadow cost** on long flights.

**Falsification Spike (Q6)**
Export one full 40 km BSP catch-lab flight (2 panes, 60 fps, WebCodecs, outside `NgZone`).
- *Pass:* 0 skipped frames, `encodeQueueSize` ≤ 8, ≤ 3× real-time wall clock, all seven landing limits match reference.
- *Fail (pivot to D):* Catch outcome diverges, queue/VRAM OOMs, or 2-pane shadow cost degrades output.
<!-- /tri:consensus-response -->

<!-- tri:consensus-response round="1" participant="claude-claude-haiku-5-5" model="Claude%20Haiku%205.5%20(claude-haiku-5-5%3B%20effort%3Dhigh)" -->
### claude-claude-haiku-5-5 (Claude Haiku 5.5 (claude-haiku-5-5; effort=high)) — 2026-11-28

**Participant: claude-claude-haiku-5-5** · Round 1 · C001

**Recommendation:** Option C, scoped to a generic `stepFrames` helper in the engine, one full-canvas render per step, and pane crops via `drawImage` source rects into per-output encoders. Page code owns cameras and the flight.

**Verified facts (from brief):**
- POC: 2 panes at 1920x1080 take 5.7 ms/frame; at 3840x1080, 10.8 ms. 60/60 frames were distinct and the virtual clock advanced exactly 1.000 s per 60 frames.
- The render-skip trap is real and silent.
- Live lab at one pane: 23.1 ms CPU, of which 11.3 ms is physics.

**Assumptions:**
- The POC scene is a sphere with no Jolt, so it excludes physics and the 267k-triangle lab load.
- Physics costs about 11 ms per fixed step offline. At that cost, a 60 s flight at 2 panes is about 3600 frames × 25–30 ms ≈ 90–110 s wall, roughly 1.5–1.8x real time. This is unmeasured.
- Jolt gives reproducible results for identical inputs and step sequences on one machine.

**Reasoning:** C is the only option that fixes frame pacing, crop, and multi-pane together. B still has to render each frame in real time at 60 fps, and the lab already misses that at one pane, so two panes fail. D gives the strongest determinism but needs a second flight representation. I would log per-step poses as a cheap byproduct, so D stays available as a fallback.

**Strongest alternative: B.** It runs the interactive code path unchanged, so there is no question about whether the exported flight matches what Bruno sees. Its cost is wall time and an inability to reach 60 fps in real time.

**Q2 (determinism):** Offline stepping at fixed 1/60 s is a different integration from the interactive variable-dt path, so the export is a canonical fixed-step flight, not a replay of the interactive one. Bound it with two tests:
1. Same seed, two offline runs: landing limits must match exactly.
2. Compare against an interactive run forced to the same fixed step, with a tolerance set before the test.

**Material risks:**
- Encoder backpressure: await `encodeQueueSize` drain between frames.
- 4K memory: one 3840x1080 RGBA frame is about 16.6 MB. Keep frames on the GPU via `VideoFrame` and avoid `getImageData`.
- Angular change detection: run ticks outside NgZone.
- Autopilot must use only virtual time, never `Date.now` or `performance.now`.
- Narration and audio are aligned by frame index, outside the 3D frames.
- Long flights need chunked encoding.

**Q4 (split view):** Render once and crop. Each pane keeps the canvas pixel density, and each output gets one encode. Render separately only when a pane needs more resolution than the canvas gives.

**Q3 (location):** The engine owns the clock, stepping, pane rects, and a frame-sink interface. The encoder is an adapter. Page code owns cameras and the flight. Make the render skip explicit (a `force` option) instead of silent.

**Confidence:** about 75% on the architecture direction. Low-to-medium on Jolt determinism and on the wall-time estimate.

**Falsifying experiment:** Run the real catch lab with physics on through the stepping harness, 1920x1080, 2 panes, full flight, twice. Record physics vs. render ms per frame, the wall/real ratio, landing limits, peak encoder queue, and memory.
- **Pass:** landing limits are bit-identical across runs, wall/real ≤ 2.0x, no duplicate frame hashes, queue stays bounded, memory is flat, and the interactive fixed-step comparison is within the pre-set tolerance.
- **Fail:** nondeterministic limits, wall/real above 2.5x, or divergence beyond tolerance. Then move to D.
<!-- /tri:consensus-response -->

<!-- /tri:consensus-round -->

## Round 2

<!-- tri:consensus-round round="2" -->
<!-- /tri:consensus-round -->

## Outcome

Recommendation (advisory; written before the developer decision). Simple panel with no repository access, so these are hypotheses, not findings. The POC numbers in the brief are render-only: they exclude Jolt and the lab's per-frame Angular sync, so they are a floor, not the lab's export cost.

**Developer decision (Bruno, 2026-11-28).** Smoothness is the goal; determinism is out of scope. The catch lab does not need precision or bit-exact replay, so the export may step the simulation at a fixed 1/60 s and need not match an interactive run within tolerances. The one hard requirement is low priority: the export must keep running while a GPU-heavy game is in the foreground, taking longer as needed without costing the game its frame rate. Recorded in [ER 091](/docs/engineering-records/091_offline-frame-export.md) and [PLAN-091](/docs/plans/091_offline-frame-export.md).

Common ground:
- **All four choose Option C (offline fixed-step stepping).** B is rejected because the lab already misses 60 fps at one pane, so slowing or speeding footage cannot make two panes keep up. D is kept only as a fallback.
- **Render once per step into the multi-pane canvas, then crop each pane by source rect.** Unanimous; per-pane rendering is only justified when a pane needs more resolution than the canvas can give. Shadow maps should render once per frame, not per pane.
- **Engine owns the virtual clock and stepping only** (plus viewport rects and a monotonic-clock guard or an explicit `force`), while BSP owns cameras, flight, encoder policy and captions/narration.
- **The real risk is determinism, not speed.** A fixed 1/60 s step is a different integration from the interactive variable-dt path, so the export is a canonical fixed-step flight, not a replay of what Bruno watched, unless both paths share one accumulator.
- **Same falsifying spike:** one seeded catch-lab flight, interactive vs stepped, compare all seven landing limits and key trajectory points against tolerances agreed beforehand; plus unique frames per simulated second, a bounded encoder queue, flat memory, and wall time within about 2–3× real time. Failure inverts the choice to D.
- **Shared technical risks:** WebCodecs backpressure and a bounded in-flight frame count; 4K frame memory (about 16.6 MB per 3840×1080 RGBA frame); Angular change detection inside every manual tick (run outside NgZone); and wall-clock escapes (`Date.now`/`performance.now`) in physics or the autopilot.

Disagreements:
- **How far to trust the stepped flight.** DeepSeek and Hydrogen want one fixed-dt accumulator shared by interactive and offline paths, so the two are the same integrator. Haiku is blunt that without it the export is a different flight, and names B as its strongest alternative because B runs the untouched path. Luna accepts possible divergence and would validate by tolerance instead.
- **What D is for.** Luna treats trace replay as the pivot if fixed-step runs cannot reproduce the limits. DeepSeek and Haiku would log state or poses per step anyway, making D a near-free byproduct rather than a second system.
- **Readback.** My POC used `readPixels` only to make its timings real. Hydrogen says drop it from the exporter, DeepSeek wants async readback or `transferToImageBitmap`, Haiku wants frames kept on the GPU via `VideoFrame`. The measurement technique is not the export technique.

Open questions:
- Does Jolt reproduce identically for the same step sequence on one machine (contact ordering, sleep thresholds)?
- Does the lab's autopilot or physics read wall time anywhere?
- What does the lab's per-frame Angular sync cost inside a manual tick, on top of 11.3 ms of physics?
- Pane resolution policy: two 1920×1080 crops from a 3840-wide canvas, or 960-wide panes in a 1920 canvas?
- Which of the two determinism strategies (shared accumulator vs tolerance-only) Bruno accepts.

The panel supports Option C with pane crops and an engine-owned stepper. Whether to align interactive flight to a fixed accumulator is the developer's call, not the panel's.

## Panel execution

- agy:gemini-4-hydrogen: recorded
- codex:gpt-6-luna: recorded
- claude:claude-haiku-5-5: recorded
- opencode:opencode-go/deepseek-v4.1-flash: recorded
