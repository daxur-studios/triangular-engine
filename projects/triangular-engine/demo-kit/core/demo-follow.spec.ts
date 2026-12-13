import { DemoFollowCamera } from './demo-follow';

describe('preferred demo follow camera', () => {
  const views = [
    { angle: 'side', yawDeg: 0, distanceM: 5 },
    { angle: 'turn', yawDeg: 20, distanceM: 5 },
    { angle: 'high', yawDeg: 45, elevationDeg: 75, distanceM: 6 },
  ] as const;
  const clear = () => 1;
  const covered = (name: string) => name === 'side' ? 0 : 1;
  const onlyHigh = (name: string) => name === 'high' ? 1 : 0;

  it('keeps separate short losses from accumulating, including total cover', () => {
    const camera = new DemoFollowCamera(views);
    camera.update(0, clear);
    camera.update(1, covered);
    expect(camera.update(1.99, covered).angle).toBe('side');
    camera.update(2, clear);
    camera.update(2.1, covered);
    expect(camera.update(3, covered).angle).toBe('side');
    expect(camera.update(3.1, covered)).toEqual({ angle: 'turn', transition: 'cut' });
  });

  it('glides for partial cover, waits at least three seconds and goes home', () => {
    const camera = new DemoFollowCamera(views);
    const partial = (name: string) => name === 'side' ? 0.5 : 1;
    camera.update(0, clear);
    camera.update(1, partial);
    expect(camera.update(2, partial)).toEqual({ angle: 'turn', transition: 'glide' });
    camera.update(2.1, clear);
    expect(camera.update(4.9, clear).angle).toBe('turn');
    expect(camera.update(5, clear)).toEqual({ angle: 'side', transition: 'glide' });
  });

  it('leaves the last resort for a lower view even while home is blocked', () => {
    const camera = new DemoFollowCamera(views);
    expect(camera.update(0, onlyHigh).angle).toBe('high');
    camera.update(1, covered);
    camera.update(2, clear);
    expect(camera.update(3, covered).angle).toBe('turn');
    camera.update(4, clear);
    camera.update(5, covered);
    camera.update(6, clear);
    expect(camera.update(7.9, clear).angle).toBe('turn');
    expect(camera.update(8, clear).angle).toBe('side');
  });

  it('waits for a clearing profile instead of detouring to an earlier fallback', () => {
    const camera = new DemoFollowCamera(views);
    camera.reset('high');
    camera.update(0, covered);
    camera.update(0.1, clear);
    expect(camera.update(2, clear).angle).toBe('high');
    expect(camera.update(2.1, clear).angle).toBe('side');
  });

  it('does not charge the initial framing against the time between automatic changes', () => {
    const camera = new DemoFollowCamera(views);
    camera.update(7, covered);
    camera.update(7.15, clear);
    expect(camera.update(9.15, clear).angle).toBe('side');
  });

  it('can stay on a fallback and still react to new obstructions', () => {
    const camera = new DemoFollowCamera(views, { autoReturn: false, toleranceS: 0.25 });
    camera.update(0, covered);
    camera.update(1, clear);
    expect(camera.update(20, clear).angle).toBe('turn');
    camera.update(21, onlyHigh);
    expect(camera.update(21.25, onlyHigh).angle).toBe('high');
  });

  it('holds on pause and clears stale history on restore, restart and rewind', () => {
    const camera = new DemoFollowCamera(views);
    camera.reset('high');
    camera.update(10, clear);
    expect(camera.update(10, clear).angle).toBe('high');
    expect(camera.update(0, covered).angle).toBe('turn');
    camera.reset();
    expect(camera.update(0, clear).angle).toBe('side');
    expect(camera.update(1, () => 0).angle).toBe('side');
    expect(camera.update(3, () => 0).angle).toBe('side');
  });

  it('caps elevations, preserving the requested distance', () => {
    const camera = new DemoFollowCamera(views);
    expect(camera.offsetM()[1]).toBeCloseTo(5 * Math.sin(Math.PI / 9));
    expect(camera.offsetM('high')[1]).toBeCloseTo(6 / Math.sqrt(2));
    expect(Math.hypot(...camera.offsetM('high'))).toBeCloseTo(6);
    const low = new DemoFollowCamera(views, { maxElevationDeg: 15, preferredElevationDeg: 10 });
    expect(low.offsetM()[1]).toBeCloseTo(5 * Math.sin(Math.PI / 18));
    expect(low.offsetM('high')[1]).toBeCloseTo(6 * Math.sin(Math.PI / 12));
  });

  it('rejects ambiguous names, invalid timings and scores', () => {
    expect(() => new DemoFollowCamera([views[0], views[0]])).toThrow();
    expect(() => new DemoFollowCamera(views, { toleranceS: -1 })).toThrow();
    expect(() => new DemoFollowCamera(views).update(0, () => NaN)).toThrow();
  });
});
