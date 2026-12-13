import { Box3, Matrix4, OrthographicCamera, PerspectiveCamera, Vector3, WebGPUCoordinateSystem } from 'three';
import { interpolateDemoCameraPose, projectDemoBoundsPx, type DemoCameraPose } from './demo-framing';
import { DemoOverlay } from './demo-overlay';

describe('demo framing', () => {
  const start: DemoCameraPose = { positionM: [1, 0, -5], targetM: [0, 0, 0] };
  const end: DemoCameraPose = { positionM: [-1, 0, -5], targetM: [0, 0, 0] };
  const camera = new OrthographicCamera(-2, 2, 2, -2, 0.1, 20);
  const box = new Box3(new Vector3(-1, -1, -5), new Vector3(1, 1, -3));

  it('takes the short arc across the yaw seam and can be interrupted', () => {
    const mid = interpolateDemoCameraPose(start, end, 0.5);
    expect(mid.positionM[2]).toBeCloseTo(-Math.sqrt(26));
    expect(interpolateDemoCameraPose(mid, start, 0).positionM[2]).toBeCloseTo(mid.positionM[2]);
    expect(interpolateDemoCameraPose(start, end, 2)).toBe(end);
  });

  it('carries the outgoing pose with a moving target', () => {
    const mid = interpolateDemoCameraPose(start, end, 0.5, [2, 4, 6]);
    expect(mid.targetM).toEqual([1, 2, 3]);
    expect(mid.positionM[0]).toBeCloseTo(1);
  });

  it('projects world and transformed boxes, reporting partially visible edges', () => {
    expect(projectDemoBoundsPx(box, camera, 200, 100)).toEqual({ x: 50, y: 25, width: 100, height: 50, inside: true });
    expect(projectDemoBoundsPx(box, camera, 200, 100, new Matrix4().makeTranslation(2, 1, 0)))
      .toEqual({ x: 150, y: 0, width: 50, height: 50, inside: false });
    expect(projectDemoBoundsPx(box, camera, 200, 100, new Matrix4().makeTranslation(5, 0, 0))).toBeUndefined();
  });

  it('rejects empty and depth-clipped subjects for both depth conventions', () => {
    expect(projectDemoBoundsPx(new Box3(), camera, 100, 100)).toBeUndefined();
    const eye = new PerspectiveCamera(70, 1, 1, 20);
    const near = box.clone().translate(new Vector3(0, 0, 2.2));
    expect(projectDemoBoundsPx(near, eye, 100, 100)).toBeUndefined();
    eye.coordinateSystem = WebGPUCoordinateSystem;
    eye.updateProjectionMatrix();
    expect(projectDemoBoundsPx(near, eye, 100, 100)).toBeUndefined();
    expect(projectDemoBoundsPx(box, eye, 100, 100)?.inside).toBeTrue();
  });

  it('uses a solid attached name tag and removes it on disposal', () => {
    const overlay = new DemoOverlay({ anchor: document.body });
    try {
      overlay.update({ camera, subjectLocal: new Vector3(0, 0, -4), subjectSizeM: 2, label: 'Pilot',
        telemetry: {}, focusBox: true, telemetryStrip: false });
      const boxEl = document.querySelector<HTMLElement>('[data-demo-kit="focus-box"]')!;
      expect(boxEl.textContent).toBe('Pilot');
      expect(boxEl.style.borderColor).toBe(boxEl.querySelector('span')!.style.backgroundColor);
      expect(getComputedStyle(boxEl).boxShadow).toBe('none');
    } finally {
      overlay.dispose();
    }
    expect(document.querySelector('[data-demo-kit="focus-box"]')).toBeNull();
  });
});
