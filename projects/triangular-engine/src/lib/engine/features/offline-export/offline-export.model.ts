/**
 * Types for the offline (off-camera) frame export: the engine steps the
 * simulation at a fixed rate and {@link exportOfflineVideo} encodes one frame
 * per step, so output smoothness never depends on wall-clock frame rate.
 */

import type { Camera } from 'three';

/**
 * Normalized viewport rectangle `[x, y, width, height]`, each `0–1` of the
 * rendered canvas, origin **bottom-left** — the same convention as
 * `MultiViewportService` and `<camera [viewport]>`.
 */
export type OfflineViewportRect = readonly [x: number, y: number, width: number, height: number];

/**
 * A camera the export renders into its own pane, with the normalized rectangle
 * it draws into (origin bottom-left).
 *
 * Supplying cameras switches the export from "crop the page's one render" to
 * "render this scene once per camera, here": the same mechanism
 * `MultiViewportService` uses on screen, so an export can show a split view
 * without the page holding one live.
 */
export interface IOfflineExportCamera {
  readonly camera: Camera;
  readonly viewport: OfflineViewportRect;
}

/** A rectangle in whole pixels, origin top-left (canvas 2D convention). */
export interface IPixelRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * One pane of the output frame: which part of the rendered canvas to copy
 * (`source`) and where it lands in the exported image (`target`).
 */
export interface IOfflineExportPane {
  /**
   * Normalized rectangle of the rendered canvas to copy, origin bottom-left.
   * One pane per rendered viewport, so a split-screen render becomes a
   * split-screen video.
   */
  readonly source: OfflineViewportRect;
  /**
   * Normalized rectangle of the output frame to draw into, origin bottom-left.
   * Defaults to `source`, which keeps the render's layout. Use `[0, 0, 1, 1]`
   * to crop a single pane to the full video frame.
   */
  readonly target?: OfflineViewportRect;
}

/** Per-frame context handed to {@link IOfflineExportOptions.draw}. */
export interface IOfflineExportFrame {
  /** 0-based index of the frame just rendered. */
  readonly frameIndex: number;
  readonly frameCount: number;
  /** Simulation time of this frame, in seconds (all frames are exactly `1/fps` apart). */
  readonly timeS: number;
  readonly width: number;
  readonly height: number;
  /** Output 2D context, after the panes have been copied. Draw HUD here. */
  readonly context: CanvasRenderingContext2D;
  /** Where each pane landed in the output, in whole pixels. */
  readonly panes: readonly IPixelRect[];
}

/** Progress of a running export, emitted once per rendered frame. */
export interface IOfflineExportProgress {
  /** Frames finished, including the one this event reports. */
  readonly framesDone: number;
  readonly frameCount: number;
  /** Simulation seconds covered so far. */
  readonly virtualS: number;
  /** Wall time since the export started, ms. */
  readonly elapsedMs: number;
  /** Average main-thread work per frame so far (render, copy, encode submit), ms. */
  readonly workMsPerFrame: number;
  /** Average wall time per frame so far, including the low-priority sleep, ms. */
  readonly periodMsPerFrame: number;
  /** Estimated remaining wall time, ms (0 when unknown). */
  readonly etaMs: number;
  /**
   * True when the document is hidden. A hidden tab is throttled to about one
   * timer wake per second and can be frozen entirely, which slows or stalls
   * the pacing sleep; the frame spacing in the file is unaffected.
   */
  readonly pageHidden: boolean;
}

/** Options for {@link exportOfflineVideo}. */
export interface IOfflineExportOptions {
  /** Number of frames to render. Required; video length is `frames / fps` seconds. */
  readonly frames: number;
  /** Frames per second of the output and of the simulation step. Default 60. */
  readonly fps?: number;
  /** Output width in pixels. Defaults to the renderer's drawing-buffer width. */
  readonly width?: number;
  /** Output height in pixels. Defaults to the renderer's drawing-buffer height. */
  readonly height?: number;
  /**
   * Panes to copy from each rendered frame. Defaults to the whole canvas, or
   * to one pass-through pane per entry in `cameras`.
   */
  readonly panes?: readonly IOfflineExportPane[];
  /**
   * Cameras to render as panes instead of cropping the page's live view. The
   * export registers a render pipeline for its duration and draws the scene
   * once per camera into that camera's viewport. Position the cameras from a
   * `beforeRender$` subscription; that phase runs after this frame's physics
   * and before the render, during stepping too.
   */
  readonly cameras?: readonly IOfflineExportCamera[];
  /**
   * Low-priority duty cycle: after one frame of work, sleep
   * `(pacing - 1) × work`. `1` (default) runs flat out and blocks the main
   * thread for the whole export; `4` gives the page (and a foreground game)
   * three quarters of the time.
   */
  readonly pacing?: number;
  /** Target encoder bitrate in bits per second. Default 8 Mbps. */
  readonly bitrate?: number;
  /** Draw into the composed frame before encoding (HUD, captions, per-pane labels). */
  readonly draw?: (frame: IOfflineExportFrame) => void;
  /** Called once per rendered frame. Keep it cheap: it runs on the export loop. */
  readonly onProgress?: (progress: IOfflineExportProgress) => void;
  /**
   * Stop early: checked after every frame, so the file ends on the outcome it
   * reports (a catch, a touchdown, a crash). The encoded length is then
   * `framesDone / fps`, not `frames / fps`.
   */
  readonly stopWhen?: (progress: IOfflineExportProgress) => boolean;
  /** Cancels the export; the promise rejects with {@link OfflineExportAbortedError}. */
  readonly signal?: AbortSignal;
}

/** A finished export. */
export interface IOfflineExportResult {
  /** The encoded WebM file (`video/webm`). */
  readonly blob: Blob;
  /** The codec actually configured, for example `vp09.00.10.08` or `vp8`. */
  readonly codec: string;
  readonly width: number;
  readonly height: number;
  readonly frames: number;
  readonly fps: number;
  /** `frames / fps`, s. */
  readonly durationS: number;
  readonly bytes: number;
  /** Wall time of the whole export, ms. */
  readonly wallMs: number;
  /** Summed main-thread work, ms (render, copy, encode submit — not the sleeps). */
  readonly workMs: number;
  /** Average work per frame, ms. */
  readonly workMsPerFrame: number;
  /** Average wall time per frame including pacing sleep, ms. */
  readonly periodMsPerFrame: number;
}
