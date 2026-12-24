import { Quaternion, Vector3 } from 'three';
import { CursorHand, seededRandom } from './cursor-hand';
import { flatSurface, type GroundPoint, roundSurface } from './hand-surface';
import { type IPresenceFrame, pointOn, type PresencePosition, resolvePoint, turnAboutY } from './presence';
import { COMMON_SIGNALS, type ISignalSet, wheelChoice } from './signals';

const near = (actual: readonly number[], expected: readonly number[], digits = 6) =>
  expected.forEach((value, i) => expect(actual[i]).toBeCloseTo(value, digits));

describe('presence points', () => {
  it('stay on a thing that moves and turns any way, like a Three.js child', () => {
    const start = new Quaternion(0.2, -0.4, 0.1, 0.9).normalize();
    const end = new Quaternion(-0.5, 0.3, 0.7, 0.2).normalize();
    const ship: IPresenceFrame = { id: 'ship', position: [10, 4, 5], turn: start.toArray() as never };
    const point = pointOn(ship, [12, 7, 1]);
    const moved: IPresenceFrame = { id: 'ship', position: [-3, 8, 2], turn: end.toArray() as never };
    const expected = new Vector3(2, 3, -4).applyQuaternion(start.clone().invert()).applyQuaternion(end).add(new Vector3(-3, 8, 2));
    near(resolvePoint(point, () => moved)!, expected.toArray());
    expect(resolvePoint(point, () => null)).toBeNull();
  });

  it('turn about Y the way Three.js does', () => {
    const point = pointOn({ id: 'pad', position: [0, 0, 0], turn: turnAboutY(0) }, [0, 2, 4]);
    const turned = resolvePoint(point, () => ({ id: 'pad', position: [0, 0, 0], turn: turnAboutY(Math.PI / 2) }))!;
    near(turned, new Vector3(0, 2, 4).applyAxisAngle(new Vector3(0, 1, 0), Math.PI / 2).toArray());
  });

  it('without a target stay put in the world', () => {
    expect(resolvePoint(pointOn(null, [1, 2, 3]))).toEqual([1, 2, 3]);
  });
});

describe('roundSurface', () => {
  const center: PresencePosition = [100, -50, 20];
  const anchors: readonly PresencePosition[] = [[100, -50, 900], [100, 900, 20], [100, -900, 20], [700, 300, -400]];

  it('keeps distances from the anchor and finds the same spot again', () => {
    for (const anchor of anchors) {
      const ground = roundSurface({ center, radius: 500, anchor });
      for (const at of [[0, 0], [120, -40], [-600, 300], [0, 900]] as readonly GroundPoint[]) {
        const place = new Vector3(...ground.place(at, 0));
        expect(place.distanceTo(new Vector3(...center))).toBeCloseTo(500, 6);
        const walked = place.clone().sub(new Vector3(...center)).angleTo(new Vector3(...anchor).sub(new Vector3(...center))) * 500;
        expect(walked).toBeCloseTo(Math.hypot(...at), 4);
        near(ground.locate(ground.place(at, 30)), at, 4);
      }
    }
  });

  it('matches flat ground close to an anchor at the top', () => {
    const round = roundSurface({ center: [0, -1e6, 0], radius: 1e6, anchor: [0, 0, 0] });
    near(round.place([30, -20], 5), flatSurface().place([30, -20], 5), 2);
  });
});

describe('CursorHand', () => {
  const run = (hand: CursorHand, seconds: number, each: (hand: CursorHand) => void = () => {}) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      hand.step(1 / 60, false);
      each(hand);
    }
  };

  it('glides to where it was sent and moves the same way with the same seed', () => {
    const paths = [0, 1].map(() => {
      const hand = new CursorHand({ start: [0, 0], random: seededRandom(3) });
      hand.moveTo([200, -80], 0.2);
      const path: string[] = [];
      run(hand, 5, h => path.push(JSON.stringify([h.position(), h.view()])));
      expect(hand.moving).toBeFalse();
      near(hand.at, [200, -80]);
      return path;
    });
    expect(paths[0]).toEqual(paths[1]!);
  });

  it('makes the same movement in a world of another size', () => {
    const [small, big] = [0.01, 1].map(scale => {
      const hand = new CursorHand({ start: [0, 0], random: seededRandom(5), scale });
      hand.moveTo([300 * scale, 100 * scale], 0);
      run(hand, 1.1);
      return hand.shownAt().map(v => v / scale);
    });
    near(small!, big!, 6);
  });

  it('stays on the ground of a planet, and looks from above it with the local up', () => {
    const surface = roundSurface({ center: [0, 0, 0], radius: 300, anchor: [300, 0, 0] });
    const hand = new CursorHand({ start: [0, 0], random: seededRandom(9), scale: 0.3, surface });
    hand.moveTo([250, 200], 0);
    run(hand, 6, h => {
      expect(Math.hypot(...h.position())).toBeCloseTo(300, 6);
      const { position, target, up } = h.view();
      expect(Math.hypot(...position)).toBeGreaterThan(310);
      near(up!.map(v => v * 300), target);
    });
  });
});

describe('signals', () => {
  it('a tap or a small slip sends the plain signal, and directions follow the wheel', () => {
    expect(wheelChoice(COMMON_SIGNALS, 0, 0)).toBe('look');
    expect(wheelChoice(COMMON_SIGNALS, 10, -12)).toBe('look');
    expect(wheelChoice(COMMON_SIGNALS, 0, -90)).toBe('do');
    expect(wheelChoice(COMMON_SIGNALS, 90, -20)).toBe('help');
    expect(wheelChoice(COMMON_SIGNALS, -90, -20)).toBe('mine');
  });

  it('a game can bring its own set', () => {
    const info = { label: '', icon: '', hint: '' };
    const set: ISignalSet<'hi' | 'attack' | 'pray'> = { tap: 'hi', wheel: ['attack', 'pray'], info: { hi: info, attack: info, pray: info } };
    expect(wheelChoice(set, 0, -90)).toBe('attack');
    expect(wheelChoice(set, 0, 90)).toBe('pray');
    expect(wheelChoice({ ...set, wheel: [] }, 0, 90)).toBe('hi');
  });
});
