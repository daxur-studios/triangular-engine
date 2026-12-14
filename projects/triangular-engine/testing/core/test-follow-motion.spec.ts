import { measureFollowMotion } from './test-follow-motion';

describe('measureFollowMotion', () => {
  const path = (values: number[]) => values.map((y, travel) => ({ x: 5, y, travel }));

  it('finds vertical and diagonal oscillation and reports the first worst frame', () => {
    const samples = path([0, 4, 0, 4]);
    expect(measureFollowMotion(samples).reversals).toBe(2);
    expect(measureFollowMotion(samples.map(s => ({ ...s, x: s.y * 0.75 })))).toEqual({
      frames: 4, travel: 3, jitterPx: 5, peakFrame: 1, reversals: 2, stalls: 0, backwards: 0,
    });
  });

  it('distinguishes slow drift, small noise and backtracking on a stationary screen', () => {
    expect(measureFollowMotion(path([0, 1, 2])).reversals).toBe(0);
    expect(measureFollowMotion(path([0, 0.1, 0])).reversals).toBe(0);
    const report = measureFollowMotion([1, 2, 2, 1].map(travel => ({ x: 0, y: 0, travel })));
    expect(report.jitterPx).toBe(0);
    expect(report.stalls).toBe(1);
    expect(report.backwards).toBe(1);
  });

  it('rejects missing or invalid evidence', () => {
    expect(() => measureFollowMotion(path([0, 1]))).toThrow();
    expect(() => measureFollowMotion(path([0, NaN, 0]))).toThrow();
    expect(() => measureFollowMotion(path([0, 1, 0]), -1)).toThrow();
  });
});
