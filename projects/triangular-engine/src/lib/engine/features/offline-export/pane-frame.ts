import type { IPixelRect, IOfflineExportPane, OfflineViewportRect } from './offline-export.model';

/** Clamp a normalized coordinate range to the `0–1` canvas. */
function clampRange(start: number, length: number): [start: number, end: number] {
  const a = Math.min(1, Math.max(0, start));
  const b = Math.min(1, Math.max(a, start + length));
  return [a, b];
}

/**
 * Convert a normalized viewport rectangle (origin bottom-left, as Three.js and
 * `MultiViewportService` use) into a whole-pixel rectangle of the rendered
 * canvas, in the canvas 2D convention (origin top-left).
 *
 * Edges are rounded, not widths, so adjacent panes share a boundary exactly and
 * never leave a one-pixel gap or overlap at odd canvas sizes.
 */
export function panePixelRect(rect: OfflineViewportRect, canvasWidth: number, canvasHeight: number): IPixelRect {
  const [nx, ny, nw, nh] = rect;
  const [left, right] = clampRange(nx, nw);
  const [bottom, top] = clampRange(ny, nh);
  const x = Math.round(left * canvasWidth);
  const width = Math.round(right * canvasWidth) - x;
  const height = Math.round(top * canvasHeight) - Math.round(bottom * canvasHeight);
  return {
    x,
    y: canvasHeight - Math.round(top * canvasHeight),
    width,
    height,
  };
}

/** Source and destination rectangles for copying one pane into the output frame. */
export interface IPaneDrawRects {
  /** Source rectangle on the rendered canvas, pixels, top-left origin. */
  readonly source: IPixelRect;
  /** Destination rectangle on the output frame, pixels, top-left origin. */
  readonly target: IPixelRect;
}

/** Copy the current rendered panes to the output frame. */
export function drawPaneFrame(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  rects: readonly IPaneDrawRects[],
): void {
  // Transparent source pixels must replace the previous frame, not leave it behind.
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  for (const { source, target } of rects) {
    context.drawImage(canvas, source.x, source.y, source.width, source.height,
      target.x, target.y, target.width, target.height);
  }
}

/**
 * Resolve one pane's copy rectangles: the pane's `source` on the rendered
 * canvas and its `target` on the output frame (defaulting to the same layout).
 */
export function paneDrawRects(
  pane: IOfflineExportPane,
  canvasWidth: number,
  canvasHeight: number,
  outputWidth: number,
  outputHeight: number,
): IPaneDrawRects {
  return {
    source: panePixelRect(pane.source, canvasWidth, canvasHeight),
    target: panePixelRect(pane.target ?? pane.source, outputWidth, outputHeight),
  };
}

/**
 * Panes that keep a multi-viewport render's own layout: one pane per viewport
 * rectangle, copied straight through at the same relative position.
 */
export function panesForViewports(viewports: readonly OfflineViewportRect[]): IOfflineExportPane[] {
  return viewports.map((source) => ({ source }));
}
