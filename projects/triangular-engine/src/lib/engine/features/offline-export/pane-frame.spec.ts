import { drawPaneFrame, panePixelRect, paneDrawRects, panesForViewports } from './pane-frame';

describe('pane frame composition', () => {
  it('does not retain a moving object or overlay in transparent areas of the next frame', () => {
    const source = document.createElement('canvas');
    source.width = 8; source.height = 4;
    const rendered = source.getContext('2d')!;
    const output = document.createElement('canvas');
    output.width = 8; output.height = 4;
    const frame = output.getContext('2d')!;
    const panes = [
      paneDrawRects({ source: [0, 0, 0.5, 1] }, 8, 4, 8, 4),
      paneDrawRects({ source: [0.5, 0, 0.5, 1] }, 8, 4, 8, 4),
    ];
    rendered.fillStyle = 'red';
    rendered.fillRect(5, 1, 1, 1);
    drawPaneFrame(frame, source, panes);
    frame.fillStyle = 'blue';
    frame.fillRect(1, 1, 1, 1); // Previous frame's overlay.
    rendered.clearRect(0, 0, 8, 4);
    rendered.fillStyle = 'red';
    rendered.fillRect(6, 1, 1, 1);
    drawPaneFrame(frame, source, panes);
    expect(Array.from(frame.getImageData(5, 1, 1, 1).data)).toEqual([0, 0, 0, 0]);
    expect(Array.from(frame.getImageData(1, 1, 1, 1).data)).toEqual([0, 0, 0, 0]);
    expect(Array.from(frame.getImageData(6, 1, 1, 1).data)).toEqual([255, 0, 0, 255]);
  });
});

describe('pane frame geometry', () => {
  it('maps the bottom-left viewport of a 2×2 split to the bottom pane', () => {
    // WebGL origin is bottom-left; canvas 2D origin is top-left.
    expect(panePixelRect([0, 0, 0.5, 0.5], 1920, 1080)).toEqual({ x: 0, y: 540, width: 960, height: 540 });
    expect(panePixelRect([0.5, 0, 0.5, 0.5], 1920, 1080)).toEqual({ x: 960, y: 540, width: 960, height: 540 });
    expect(panePixelRect([0, 0.5, 0.5, 0.5], 1920, 1080)).toEqual({ x: 0, y: 0, width: 960, height: 540 });
  });

  it('makes adjacent panes share an exact boundary at odd canvas sizes', () => {
    const left = panePixelRect([0, 0, 0.5, 1], 1919, 1080);
    const right = panePixelRect([0.5, 0, 0.5, 1], 1919, 1080);
    expect(left.x + left.width).toBe(right.x);
    expect(left.x + left.width + right.width).toBe(1919);
  });

  it('keeps the whole canvas for a single full-frame pane', () => {
    expect(panePixelRect([0, 0, 1, 1], 1920, 1080)).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
  });

  it('crops a half-width pane to the full output when its target is the whole frame', () => {
    const rects = paneDrawRects({ source: [0, 0, 0.5, 1], target: [0, 0, 1, 1] }, 1920, 1080, 1920, 1080);
    expect(rects.source).toEqual({ x: 0, y: 0, width: 960, height: 1080 });
    expect(rects.target).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
  });

  it('defaults the target to the source layout', () => {
    const rects = paneDrawRects({ source: [0.5, 0, 0.5, 1] }, 3840, 1080, 1920, 1080);
    expect(rects.source).toEqual({ x: 1920, y: 0, width: 1920, height: 1080 });
    expect(rects.target).toEqual({ x: 960, y: 0, width: 960, height: 1080 });
  });

  it('clamps a viewport that runs past the canvas edge', () => {
    expect(panePixelRect([0.75, 0, 0.5, 1], 1000, 100)).toEqual({ x: 750, y: 0, width: 250, height: 100 });
  });

  it('builds one pass-through pane per viewport', () => {
    const panes = panesForViewports([[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]]);
    expect(panes).toEqual([{ source: [0, 0, 0.5, 1] }, { source: [0.5, 0, 0.5, 1] }]);
  });
});
