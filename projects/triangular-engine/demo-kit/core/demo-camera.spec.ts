import { computeDemoCameraView, fovForFraming } from './demo-camera';
import { DemoTrail } from './demo-trail';

describe('demo kit', () => {
  it('static camera stays put and looks at the subject', () => {
    const view = computeDemoCameraView({ mode: 'static', subjectM: [0, 1000, 0], staticPositionM: [300, 0, 0] });
    expect(view?.positionM).toEqual([300, 0, 0]);
    expect(view?.targetM).toEqual([0, 1000, 0]);
  });

  it('chase camera sits behind the velocity', () => {
    const view = computeDemoCameraView({ mode: 'chase', subjectM: [0, 100, 0], velocityMps: [0, -10, 0], distanceM: 50 });
    expect(view?.positionM[1]).toBeCloseTo(150);
  });

  it('side camera keeps its side when the sideways velocity reverses', () => {
    const first = computeDemoCameraView({ mode: 'side', subjectM: [0, 1000, 0], velocityMps: [10, -200, 0], distanceM: 50 });
    const reversed = computeDemoCameraView({ mode: 'side', subjectM: [0, 900, 0], velocityMps: [-10, -200, 0], distanceM: 50, sideAxis: first?.sideAxis });
    expect(first?.sideAxis).toBeDefined();
    expect(reversed?.positionM[2]).toBeCloseTo(first!.positionM[2], 6);
    // Without the latched axis the same reversal lands on the opposite side.
    const unlatched = computeDemoCameraView({ mode: 'side', subjectM: [0, 900, 0], velocityMps: [-10, -200, 0], distanceM: 50 });
    expect(Math.sign(unlatched!.positionM[2])).toBe(-Math.sign(first!.positionM[2]));
  });

  it('side camera keeps the side it took during a vertical fall once sideways speed appears', () => {
    const fall = computeDemoCameraView({ mode: 'side', subjectM: [0, 1000, 0], velocityMps: [0, -200, 0], distanceM: 50 });
    expect(fall?.sideAxis).toBeDefined();
    expect(Math.hypot(fall!.positionM[0], fall!.positionM[2])).toBeCloseTo(50, 6);
    // Sideways speed grows past the point where it would pick a side of its own; the camera must not move to it.
    for (const vx of [-5, 5]) {
      const drifting = computeDemoCameraView({ mode: 'side', subjectM: [0, 900, 0], velocityMps: [vx, -200, 0], distanceM: 50, sideAxis: fall?.sideAxis });
      expect(drifting?.positionM[0]).toBeCloseTo(fall!.positionM[0], 6);
      expect(drifting?.positionM[2]).toBeCloseTo(fall!.positionM[2], 6);
    }
  });

  it('free mode leaves the camera alone', () => {
    expect(computeDemoCameraView({ mode: 'free', subjectM: [0, 0, 0] })).toBeUndefined();
  });

  it('framing sets a narrower field of view at long range', () => {
    expect(fovForFraming(600, 10000)).toBeLessThan(fovForFraming(600, 1000));
  });

  it('trail only stores points once the subject has moved', () => {
    const trail = new DemoTrail({ minStepM: 5 });
    expect(trail.record([0, 0, 0], 1, 0)).toBeTrue();
    expect(trail.record([1, 0, 0], 1, 1)).toBeFalse();
    expect(trail.record([6, 0, 0], 1, 2)).toBeTrue();
    expect(trail.tickPoints(1).length).toBe(2);
  });
});
