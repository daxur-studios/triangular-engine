# Offline frame export

Record a smooth video of a scene without depending on wall-clock frame rate:
the engine steps the simulation at a fixed rate and the export encodes one frame
per step. A loaded machine produces the same file, just later.

Use it for authored exports — a 60 fps clip of a flight, a split-view recording
of one simulation from several cameras. For narrated UI walkthroughs where the
page is played and filmed, keep the real-time stop-motion/Playwright recipe.

- API: `exportOfflineVideo`, `panesForViewports`, `paneDrawRects`, `muxToSimpleWebm` from `triangular-engine`.
- Engine primitive: `EngineService.beginStepping()` / `stepFrame(deltaMs)` / `endStepping()`.

## The stepping contract

```ts
engine.beginStepping();          // stops the animation loop, starts a clock at 0
engine.stepFrame(1000 / 60);     // advances 1/60 s, runs the whole frame once
engine.stepFrame(1000 / 60);
engine.endStepping();            // leaves the loop stopped; call startAnimationLoop() to resume
```

Each `stepFrame` runs the normal frame pipeline in order — `tick$`,
change-detection sync, `lateUpdate$`, `beforeRender$`, render, `renderComplete$`
— and **always renders exactly one frame**. The fps limit and the engine's
render gate are bypassed while stepping, because the caller is the pacing
authority.

On an initialized WebGPU renderer each step also refreshes the Three.js scene
pass, even if the browser never runs an animation callback between steps.
Shader time follows the caller clock in seconds, including the initial
`startMs`. A zero-duration step redraws without advancing shader time.

The clock lives in the engine, so a consumer cannot accidentally restart it
lower. If you call `tick(time)` yourself with a clock you own, keep it
monotonic: the render gate compares against the last render and a lower value
skips frames. In development the engine now warns once when it sees the clock go
backwards.

`stepFrame` starts a session by itself if you forgot `beginStepping`, so a
missing call cannot silently render nothing.

## Recipe: one clip, split view

```ts
import { exportOfflineVideo, panesForViewports } from 'triangular-engine';

const result = await exportOfflineVideo(engine, {
  frames: 600,                 // 10 s at 60 fps
  fps: 60,
  panes: panesForViewports([   // one pane per <camera [viewport]>
    [0, 0, 0.5, 1],
    [0.5, 0, 0.5, 1],
  ]),
  pacing: 4,                   // 1 frame of work : 3 of sleep
  draw: (frame) => {           // optional 2D overlay per frame
    frame.context.fillText(`pane 1`, frame.panes[0].x + 24, 40);
  },
  onProgress: (p) => console.log(`${p.framesDone}/${p.frameCount}`, p.etaMs),
});

// result.blob is a video/webm file; download it or upload it.
```

The scene keeps its own animation loop until the call starts; the export stops
it and leaves it stopped. Call `engine.startAnimationLoop()` afterwards if the
page should stay live.

## Pane crops

`IOfflineExportPane` copies one rectangle of the rendered canvas into the output
frame:

- `source` — normalized `[x, y, width, height]`, origin **bottom-left**, the same
  convention as `<camera [viewport]>` and `MultiViewportService`.
- `target` — where it lands in the video, also normalized bottom-left. It defaults
  to `source`, which preserves the on-screen layout.

So one render can produce:

| Goal | Panes |
|---|---|
| Keep a 2-pane split | `[{source:[0,0,.5,1]}, {source:[.5,0,.5,1]}]` |
| One pane, full frame | `[{source:[0,0,.5,1], target:[0,0,1,1]}]` |
| Picture-in-picture | `[{source:[0,0,1,1]}, {source:[.7,.7,.3,.3], target:[.7,.7,.3,.3]}]` |

`paneForViewports` builds the pass-through list. Adjacent panes share an exact
pixel boundary at odd canvas sizes, because edges are rounded, not widths.

A full-resolution clip of a single pane means a second export with that pane's
source and a whole-frame target. The simulation is not re-flown — only re-stepped
— so the two files stay in sync.

## Low-priority pacing

`pacing` is a duty cycle: after one frame of work the loop sleeps
`(pacing − 1) × work`. `1` runs flat out and blocks the main thread for the
whole export — the page freezes, and so does anything else in the tab.

Measured on the demo page (`/offline-render-lab`, 2 panes, 1920×1080):

| Run | Work per frame | Period | Page responsive |
|---|---|---|---|
| Flat out | 4.9 ms | 4.9 ms | no (0 timer wakes) |
| 1:3 duty | 6.1 ms | 32.6 ms | ~94 wakes/s |
| 1:3 duty, 6× GPU contention | 46 ms | 193 ms | ~65 wakes/s |

Under contention the export simply takes longer; frame count and spacing do not
change. Sleep runs on a dedicated worker timer, not a page `setTimeout`, because
a hidden or unfocused page throttles its own timers.

### Hidden tabs

A background tab is throttled to about one timer wake per second and Chrome can
freeze it entirely after a few minutes. The file stays correct — frame spacing
comes from the stepped clock, not from the timer — but the export crawls or
stalls. `progress.pageHidden` reports the condition. Keep the window visible
(another monitor, a small window, or picture-in-picture over a game) for a
predictable wall time. The engine cannot override the browser's decision to
suspend a page.

## Encoder boundary

The helper bundles a WebCodecs VP9/VP8 encoder and a minimal WebM muxer, so a
scene can produce a playable file without another dependency:

- codec: `vp09.00.10.08` when supported, `vp8` otherwise
- bitrate: `bitrate`, default 8 Mbps
- keyframe every 60 frames scaled by `fps / 60`
- at most 4 encoded packets queued before the loop waits

The muxer writes no seeking index: players stream it fine, but scratch it with
ffmpeg (`-c:v libx264`) when you need a precise index or an MP4. For MP4,
hardware encoders, or audio, pass your own encoder and drive
`beginStepping`/`stepFrame` yourself — the stepping API has no encoder
dependency.

Encoded packets are held in memory until the export ends (about 1 MB per second
at 8 Mbps), so a ten-minute clip needs roughly 600 MB.

## Traps

- **The WebGL drawing buffer is not preserved.** Copy it (`drawImage`) in the same
  task as `stepFrame`, before any `await`. The helper does.
- **DOM and CSS2D HUDs are not in the canvas.** Draw labels in `draw()` instead.
- **Post-processing occupies the single render-pipeline slot.** `MultiViewportService`
  uses that slot, so a composer and split panes cannot both be active.
- **A zero-sized canvas renders nothing.** `stepFrame` returns after the gate when
  the drawing buffer is `0×0`; give the scene a real size before exporting.
- **`renderer.info` is per render call**, so it multiplies by the pane count during
  a split export. Do not read it as a per-frame budget.
- **Thin bright lines need bitrate.** A one-pixel wireframe on black is the worst case for
  VP9: at 1–4 Mbps the encoder starves static regions and the line breaks into blocky
  ticks that look like frames stamped over each other. The exported frames are fine (check
  frame hashes); raise `bitrate`, or thicken the line in the scene. Ten seconds of 1080p at
  12 Mbps is about 15 MB.
- **High bitrate plus a small download cap: export in parts.** An export continues the
  simulation from wherever the last one stopped, so consecutive calls of N frames each
  concatenate into one continuous flight. Keep each part's `download: false` until the last,
  or keep every part far below the cap, then join them losslessly before transcoding:

  ```powershell
  ffmpeg -f concat -safe 0 -i list.txt -c copy joined.webm
  ffmpeg -i joined.webm -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p joined.mp4
  ```

  A 58 s 1476×1050 split clip at 12 Mbps came out at 14 MB as VP9 and 3.4 MB as CRF 18
  H.264, with the thin wireframes intact.

## Grey layout pass

Video-to-video tools can take camera, shape and motion from a plain grey clip and their look from a separate picture.
`NeutralLook` draws the current scene in matte grey for that. Lights and shadows stay. Lines, points, sprites,
wireframes, see-through surfaces, fog and the sky are left out, so overlays and glow do not leak into the result.

```ts
import { NeutralLook } from 'triangular-engine';

const grey = new NeutralLook({
  background: 0.75,
  toneFor: (object) => (object.name === 'sea' ? 0.35 : undefined), // number, 'hide' or 'keep'
});
engine.stepFrame(1000 / 24); // colour: copy the canvas in this task
grey.render(engine.scene, () => engine.renderer!.render(engine.scene, engine.camera)); // grey: copy it again
grey.dispose();
```

Both pictures show the same frozen instant, and the scene is back in colour afterwards. Automatic greys follow each
material's colour. Paint from textures, vertex colours or a `colorNode` becomes one flat grey, so give large
surfaces such as terrain a tone of their own if they should stand apart from the sky. The first grey render compiles
its shaders: draw one or two and discard them before recording.

## External stepped capture adapter

For external browser-level recorders that capture both the WebGL canvas and DOM HUD on a
virtual clock without touching Angular dev globals, a scene can opt in explicitly:

```ts
import { DestroyRef, inject } from '@angular/core';
import { EngineService, registerSteppedCaptureAdapter } from 'triangular-engine';

const dispose = registerSteppedCaptureAdapter(inject(EngineService), {
  id: 'main',
  afterStep: () => { /* optional UI/HUD flush */ },
});
inject(DestroyRef).onDestroy(dispose);
```

This publishes `window.__triangularSteppedCapture` (`begin(startMs?)`, `step(deltaMs)`,
`end()`, `state()`, and `scenes[id]`). `step()` checks WebGL context loss and surfaces
uncaught `engine.error$` phase failures; `end()` and `dispose()` restore the engine's
previous live animation-loop state automatically.
