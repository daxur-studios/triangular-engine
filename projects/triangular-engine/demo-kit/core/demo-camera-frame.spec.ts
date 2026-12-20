import { PerspectiveCamera, Scene, Vector3, type Vector3Tuple } from 'three';
import { DemoCameraFrame } from './demo-camera-frame';
import { computeDemoCameraView, type IDemoCameraView } from './demo-camera';
import { DemoKit } from './demo-kit';
import { DemoFollowCamera } from './demo-follow';
import { interpolateDemoCameraPose, type DemoCameraPose } from './demo-framing';

describe('surface cameras', () => {
  const origin: Vector3Tuple = [0, 0, 0];

  it('transports an up-only frame through a whole lap, including an abrupt reversal', () => {
    const frame = new DemoCameraFrame();
    for (let i = 0; i <= 120; i++) {
      const a = i * Math.PI / 60;
      frame.set(new Vector3(0, Math.cos(a), -Math.sin(a)));
      expect(frame.direction([1, 0, 0])[0]).toBeCloseTo(1, 12);
      expect(frame.direction([0, 0, 1])[1]).toBeCloseTo(Math.sin(a), 12);
    }
    frame.set(new Vector3(0, -2, 0));
    expect(frame.direction([0, 0, 1])[2]).toBeCloseTo(1);
    expect(() => frame.set(new Vector3())).toThrowError(RangeError);
    expect(() => frame.set(new Vector3(1, 0, 0), new Vector3(-2, 0, 0))).toThrowError(RangeError);
    expect(frame.direction([0, 1, 0])[1]).toBeCloseTo(-1);
  });

  it('keeps the chosen side local through velocity reversal, roll and a change in map bearing', () => {
    let view: IDemoCameraView | undefined;
    const frame = new DemoCameraFrame();
    const kit = new DemoKit({
      cameraFrame: () => frame, scene: new Scene(), camera: () => new PerspectiveCamera(),
      canvas: () => document.body, applyCameraView: v => view = v,
      subject: () => ({ positionM: origin, velocityMps: [view ? -10 : 10, 0, 0], timeS: 0, sizeM: 1, label: 'test' }),
    });
    kit.set({ camera: 'side' });
    kit.update();
    expect(view!.positionM[2]).toBeCloseTo(120);
    frame.set(new Vector3(0, 0, 2), new Vector3(1, 0, 1));
    kit.update();
    expect(view!.positionM[0]).toBeCloseTo(120);
    expect(view!.up![2]).toBeCloseTo(1);
    kit.dispose();
  });

  it('provides a usable up for stationary, vertical and static shots', () => {
    const frame = new DemoCameraFrame().set(new Vector3(0, 0, 1), new Vector3(0, -1, 0));
    for (const mode of ['chase', 'static'] as const) {
      for (const speed of [0, -10, 10]) {
        const view = computeDemoCameraView({ mode, subjectM: origin, frame,
          staticPositionM: [0, 0, 5], velocityMps: [0, 0, speed] })!;
        const up = new Vector3(...view.up!);
        expect(up.length()).toBeCloseTo(1);
        expect(up.dot(new Vector3(...view.positionM))).toBeCloseTo(0);
      }
    }
  });

  it('scores the same world eye it displays, even when looking straight down', () => {
    const frame = new DemoCameraFrame().set(new Vector3(1, 0, 0), new Vector3(0, 0, 1));
    const follow = new DemoFollowCamera([
      { angle: 'side', yawDeg: 60, distanceM: 5 },
      { angle: 'top', yawDeg: 90, distanceM: 5, elevationDeg: 90 },
    ], { maxElevationDeg: 90 });
    follow.update(0, angle => follow.offsetM(angle, frame)[0] > 4 ? 1 : 0);
    expect(follow.angle).toBe('top');
    const pose = frame.pose({ positionM: [...follow.offsetM()], targetM: origin }, [10, 0, 0]);
    expect(pose.positionM[0]).toBeCloseTo(15);
    expect(pose.up[1]).toBeCloseTo(1);
    expect(follow.offsetM('top')[1]).toBeCloseTo(5);
  });

  it('preserves the bearing of a straight-down shot during a glide', () => {
    const frame = new DemoCameraFrame().set(new Vector3(0, 0, 1), new Vector3(0, -1, 0));
    const top: DemoCameraPose = { positionM: [0, 10, 0], targetM: origin, up: [-1, 0, 0] };
    for (const t of [0, 0.5, 1]) {
      const pose = interpolateDemoCameraPose(top, top, t, undefined, { frame, anchorM: origin });
      expect(pose.up![0]).toBeCloseTo(-1, 12);
    }
  });

  it('takes the short local arc while the anchor jumps between map edges', () => {
    const from: DemoCameraPose = { positionM: [1, 3, -5], targetM: origin };
    const to: DemoCameraPose = { positionM: [-1, 3, -5], targetM: origin };
    const frame = new DemoCameraFrame();
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const anchorM: Vector3Tuple = [t < 0.5 ? 1e6 : -1e6, 0, 4];
      frame.set(new Vector3(0, Math.cos(t * Math.PI), Math.sin(t * Math.PI)), new Vector3(1, 0, 0));
      const pose = interpolateDemoCameraPose(from, to, t, undefined, { frame, anchorM });
      expect(pose.targetM).toEqual(anchorM);
      const eye = new Vector3(...pose.positionM).sub(new Vector3(...anchorM));
      const local = frame.localDirection(eye.toArray());
      expect(local[1]).toBeCloseTo(3, 8);
      expect(local[2]).toBeLessThan(-4.99);
      if (t === 0.5) expect(local[2]).toBeCloseTo(-Math.sqrt(26), 8);
      expect(eye.dot(new Vector3(...pose.up!))).toBeCloseTo(0, 8);
    }
  });
});
