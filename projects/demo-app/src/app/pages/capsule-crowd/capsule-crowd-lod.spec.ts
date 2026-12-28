import { PerspectiveCamera } from 'three';
import { CapsuleCrowdLod } from './capsule-crowd-lod';

describe('Capsule crowd automatic detail', () => {
  const camera = new PerspectiveCamera(90, 1, .1, 100);

  it('uses projected size per character with separate thresholds for zooming out and in', () => {
    const lod = new CapsuleCrowdLod(2);
    lod.prepare(camera, 800);
    expect(lod.usesImpostor(0, 0, -18)).toBe(false);
    expect(lod.usesImpostor(1, 0, -25)).toBe(true);

    expect(lod.usesImpostor(0, 0, -20)).toBe(false);
    expect(lod.usesImpostor(1, 0, -20)).toBe(true);
    expect(lod.usesImpostor(0, 0, -25)).toBe(true);
    expect(lod.usesImpostor(1, 0, -18)).toBe(false);
  });

  it('uses viewport size and keeps meshes when camera projection is unavailable', () => {
    const lod = new CapsuleCrowdLod(1);
    lod.prepare(camera, 400);
    expect(lod.usesImpostor(0, 0, -16)).toBe(true);
    lod.prepare(camera, 800);
    expect(lod.usesImpostor(0, 0, -16)).toBe(false);
    lod.prepare(undefined, 800);
    expect(lod.usesImpostor(0, 0, -40)).toBe(false);
  });
});
