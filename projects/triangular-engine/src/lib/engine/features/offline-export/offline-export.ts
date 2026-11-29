import type { EngineService } from '../../services/engine.service';
import { renderViewportCameras } from '../../services/multi-viewport.service';
import type { EngineRenderPipeline } from '../../models';
import { paneDrawRects, panesForViewports, type IPaneDrawRects } from './pane-frame';
import { muxToSimpleWebm, type IWebmPacket } from './webm-muxer';
import type {
  IOfflineExportOptions,
  IOfflineExportProgress,
  IOfflineExportResult,
  IPixelRect,
} from './offline-export.model';

/** Default output rate, frames per second. */
const DEFAULT_FPS = 60;
/** Default target bitrate, bits per second. */
const DEFAULT_BITRATE = 8_000_000;
/** Frames between keyframes, so a recording can start decoding without the whole prefix. */
const KEYFRAME_INTERVAL_FRAMES = 60;
/** Encoded packets allowed to queue in the encoder before the loop waits. */
const MAX_ENCODE_QUEUE = 4;
/** Sleep used while waiting for the encoder queue to drain, ms. */
const QUEUE_POLL_MS = 4;
/** Progress is reported every frame; this is only the lower bound of a pacing sleep, ms. */
const MIN_PACING_MS = 1;
/** Codecs tried in order; VP9 first for quality, VP8 as the compatibility fallback. */
const CODEC_CANDIDATES = ['vp09.00.10.08', 'vp8'] as const;

/** Thrown when {@link IOfflineExportOptions.signal} aborts an export. */
export class OfflineExportAbortedError extends Error {
  constructor() {
    super('Offline export was cancelled.');
    this.name = 'OfflineExportAbortedError';
  }
}

/** Browser sleep that keeps firing while the window is unfocused, falling back to `setTimeout`. */
type Sleep = (milliseconds: number) => Promise<void>;

/**
 * Render a video offline: stop the animation loop, advance the simulation by a
 * fixed `1 / fps` per frame on the engine's caller-owned clock, copy the canvas
 * (or selected panes) into an output frame, and encode it with WebCodecs.
 *
 * Because the simulation clock is stepped rather than sampled from wall time,
 * every frame is exactly `1 / fps` after the previous one however long the
 * machine takes. With `pacing > 1` the loop sleeps between frames, so a game in
 * the foreground keeps its frame rate; the export simply takes longer.
 *
 * ```ts
 * const result = await exportOfflineVideo(engine, {
 *   frames: 600,                 // 10 s at 60 fps
 *   panes: panesForViewports([   // keep the split-screen layout
 *     [0, 0, 0.5, 1],
 *     [0.5, 0, 0.5, 1],
 *   ]),
 *   pacing: 4,                   // 1 frame of work : 3 of sleep
 * });
 * ```
 *
 * Call `engine.startAnimationLoop()` afterwards (or leave the loop stopped) to
 * return to live rendering.
 *
 * @throws {OfflineExportAbortedError} When the supplied `signal` aborts.
 * @throws When WebCodecs is unavailable or no candidate codec is supported.
 */
export async function exportOfflineVideo(
  engine: EngineService,
  options: IOfflineExportOptions,
): Promise<IOfflineExportResult> {
  const fps = Math.max(1, options.fps ?? DEFAULT_FPS);
  const frameCount = Math.max(1, Math.round(options.frames));
  const canvas = engine.canvas;
  const canvasWidth = canvas.width;
  const canvasHeight = canvas.height;
  const width = Math.max(1, Math.round(options.width ?? canvasWidth));
  const height = Math.max(1, Math.round(options.height ?? canvasHeight));
  const pacing = Math.max(1, Math.round(options.pacing ?? 1));
  const bitrate = Math.max(1, Math.round(options.bitrate ?? DEFAULT_BITRATE));
  const panes = options.panes?.length
    ? options.panes
    : options.cameras?.length
      ? panesForViewports(options.cameras.map((camera) => camera.viewport))
      : [{ source: [0, 0, 1, 1] as const }];

  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error(
      'Offline export needs WebCodecs (VideoEncoder and VideoFrame). Use a current Chromium-based browser, or encode the frames yourself via the stepping API.',
    );
  }
  if (canvasWidth < 1 || canvasHeight < 1) {
    throw new Error('Offline export needs a canvas with a non-zero drawing buffer.');
  }

  const output = document.createElement('canvas');
  output.width = width;
  output.height = height;
  const context = output.getContext('2d');
  if (!context) throw new Error('Offline export could not get a 2D context for the output frame.');

  const drawRects: readonly IPaneDrawRects[] = panes.map((pane) =>
    paneDrawRects(pane, canvasWidth, canvasHeight, width, height),
  );
  const panePixels: readonly IPixelRect[] = drawRects.map((rects) => rects.target);

  const codec = await selectCodec(width, height, fps, bitrate);
  const packets: IWebmPacket[] = [];
  let encoderError: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push({
        data,
        timestampUs: chunk.timestamp,
        durationUs: chunk.duration ?? Math.round(1_000_000 / fps),
        keyFrame: chunk.type === 'key',
      });
    },
    error: (error) => {
      encoderError = error;
    },
  });
  encoder.configure({ codec, width, height, bitrate, framerate: fps });

  const stepMs = 1000 / fps;
  const keyframeInterval = Math.max(1, Math.round(KEYFRAME_INTERVAL_FRAMES * (fps / DEFAULT_FPS)));
  const pacer = createPacer();
  const sleep = pacer.sleep;
  const startedAt = performance.now();
  let workMs = 0;

  // Render the caller's cameras into the same canvas layout the panes crop,
  // using the engine pipeline so stepping and the live loop share one path.
  const cameras = options.cameras;
  const pipeline: EngineRenderPipeline | undefined = cameras?.length
    ? {
        render: () => renderViewportCameras(engine, cameras),
        setSize: () => undefined,
      }
    : undefined;
  if (pipeline) engine.registerRenderPipeline(pipeline);

  engine.beginStepping();
  try {
    for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
      throwIfAborted(options.signal);
      const frameStart = performance.now();

      engine.stepFrame(stepMs);

      // Copy immediately: the WebGL drawing buffer is not preserved past the
      // current task, so it must be read before anything awaits.
      for (const rects of drawRects) {
        context.drawImage(
          canvas,
          rects.source.x, rects.source.y, rects.source.width, rects.source.height,
          rects.target.x, rects.target.y, rects.target.width, rects.target.height,
        );
      }

      options.draw?.({
        frameIndex,
        frameCount,
        timeS: (frameIndex + 1) / fps,
        width,
        height,
        context,
        panes: panePixels,
      });

      const timestamp = Math.round((frameIndex * 1_000_000) / fps);
      const frame = new VideoFrame(output, {
        timestamp,
        duration: Math.round(1_000_000 / fps),
      });
      encoder.encode(frame, { keyFrame: frameIndex % keyframeInterval === 0 });
      frame.close();

      if (encoderError) break;

      const frameWorkMs = performance.now() - frameStart;
      workMs += frameWorkMs;
      const elapsedMs = performance.now() - startedAt;
      const framesDone = frameIndex + 1;

      const progress: IOfflineExportProgress = {
        framesDone,
        frameCount,
        virtualS: framesDone / fps,
        elapsedMs,
        workMsPerFrame: workMs / framesDone,
        periodMsPerFrame: elapsedMs / framesDone,
        etaMs: framesDone > 0 ? (elapsedMs / framesDone) * (frameCount - framesDone) : 0,
        pageHidden: isPageHidden(),
      };
      options.onProgress?.(progress);
      if (options.stopWhen?.(progress)) break;

      if (encoder.encodeQueueSize > MAX_ENCODE_QUEUE) await drainEncoder(encoder, sleep);
      if (pacing > 1) {
        // Keep the period at `pacing × work`: sleep the rest of the frame.
        const sleepMs = Math.max(MIN_PACING_MS, (performance.now() - frameStart) * (pacing - 1));
        await sleep(sleepMs);
      }
    }

    if (encoderError) throw encoderError;
    await encoder.flush();
  } finally {
    pacer.dispose();
    if (pipeline) engine.unregisterRenderPipeline(pipeline);
    encoder.close();
    engine.endStepping();
  }

  const wallMs = performance.now() - startedAt;
  if (packets.length === 0) {
    throw new Error('Offline export produced no encoded frames.');
  }

  const bytes = muxToSimpleWebm(packets, width, height, codec);
  return {
    blob: new Blob([bytes.buffer as ArrayBuffer], { type: 'video/webm' }),
    codec,
    width,
    height,
    frames: packets.length,
    fps,
    durationS: packets.length / fps,
    bytes: bytes.byteLength,
    wallMs,
    workMs,
    workMsPerFrame: workMs / frameCount,
    periodMsPerFrame: wallMs / frameCount,
  };
}

/** First codec candidate the browser can configure for this output. */
async function selectCodec(width: number, height: number, fps: number, bitrate: number): Promise<string> {
  for (const candidate of CODEC_CANDIDATES) {
    const support = await VideoEncoder.isConfigSupported({
      codec: candidate,
      width,
      height,
      bitrate,
      framerate: fps,
    }).catch(() => null);
    if (support?.supported) return candidate;
  }
  throw new Error(`No supported WebCodecs encoder for ${width}×${height} (tried ${CODEC_CANDIDATES.join(', ')}).`);
}

/** Throw the cancel error when the caller's signal has fired. */
function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new OfflineExportAbortedError();
}

/** Wait for the encoder to work through its queue, without busy-looping the main thread. */
async function drainEncoder(encoder: VideoEncoder, sleep: Sleep): Promise<void> {
  while (encoder.encodeQueueSize > MAX_ENCODE_QUEUE) await sleep(QUEUE_POLL_MS);
}

/** Whether the document is hidden (background tab), where timer-driven pacing is throttled. */
function isPageHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

/**
 * A sleep that yields the main thread, plus its worker. A dedicated worker's
 * timer is used because a hidden or unfocused page throttles `setTimeout` in
 * the page itself; the worker still wakes at the requested interval in most
 * cases.
 */
function createPacer(): { readonly sleep: Sleep; readonly dispose: () => void } {
  let worker: Worker | undefined;
  try {
    const source = 'self.onmessage = (event) => { setTimeout(() => self.postMessage(1), event.data); };';
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
  } catch {
    worker = undefined;
  }
  if (!worker) {
    return {
      sleep: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
      dispose: () => undefined,
    };
  }

  const active = worker;
  let pending: (() => void) | undefined;
  active.onmessage = () => {
    const resolve = pending;
    pending = undefined;
    resolve?.();
  };
  return {
    sleep: (milliseconds) =>
      new Promise<void>((resolve) => {
        pending = resolve;
        active.postMessage(Math.max(0, Math.round(milliseconds)));
      }),
    dispose: () => {
      pending = undefined;
      active.terminate();
    },
  };
}
