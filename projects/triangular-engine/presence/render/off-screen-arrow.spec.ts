import { PerspectiveCamera } from 'three';
import { offScreenArrow } from './off-screen-arrow';

describe('offScreenArrow', () => {
  const camera = new PerspectiveCamera(60, 640 / 600, 0.1, 1000);
  camera.updateMatrixWorld();
  const arrow = (x: number, y: number, z: number) => offScreenArrow([x, y, z], camera, 640, 600);

  it('is hidden while the target is in the picture', () => {
    expect(arrow(0, 0, -20)).toBeUndefined();
    expect(arrow(5, -5, -20)).toBeUndefined();
  });

  it('points right, left, up and down at the matching edge', () => {
    expect(arrow(100, 0, -20)!.x).toBeCloseTo(640 - 56, 3);
    expect(arrow(100, 0, -20)!.degrees).toBeCloseTo(0, 3);
    expect(arrow(-100, 0, -20)!.x).toBeCloseTo(56, 3);
    expect(arrow(0, 100, -20)!.y).toBeCloseTo(56, 3);
    expect(arrow(0, 100, -20)!.degrees).toBeCloseTo(-90, 3);
    expect(arrow(0, -100, -20)!.y).toBeCloseTo(600 - 56, 3);
  });

  it('points to the correct side when the target is behind the camera', () => {
    expect(arrow(10, 0, 20)!.x).toBeCloseTo(640 - 56, 3);
    expect(arrow(-10, 0, 20)!.x).toBeCloseTo(56, 3);
  });

  it('stays inside the view for a target straight behind', () => {
    const { x, y } = arrow(0, 0, 20)!;
    expect(x).toBeGreaterThanOrEqual(56);
    expect(x).toBeLessThanOrEqual(640 - 56);
    expect(y).toBeGreaterThanOrEqual(56);
    expect(y).toBeLessThanOrEqual(600 - 56);
  });
});
