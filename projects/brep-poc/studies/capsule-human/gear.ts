import {
  BufferGeometry,
  CatmullRomCurve3,
  TubeGeometry,
  Vector3,
  Group,
  LatheGeometry,
  Mesh,
  TorusGeometry,
  Vector2,
} from 'three';
import type { Appearance, proportions } from './looks.ts';

type Point = [number, number, number];
type Tools = {
  add: (
    geometry: BufferGeometry,
    colour: string,
    centre: Point,
    gloss?: number,
  ) => Mesh;
  oval: (
    colour: string,
    centre: Point,
    x: number,
    y?: number,
    z?: number,
    gloss?: number,
  ) => Mesh;
  tube: (
    colour: string,
    radius: number,
    ...points: Point[]
  ) => Mesh & { start: Mesh; cap: Mesh };
  block: (centre: Point, radius: number) => void;
};
const rubber = '#392f31';
const metal = '#897772';
const sides = [-1, 1];

// Soft bevels around the radio shells and the inset goggle lenses.
function disc(radius: number, depth: number) {
  const d = depth / 2,
    r = radius,
    b = Math.min(3, d);
  return new LatheGeometry(
    [
      [0, -d],
      [r - b, -d],
      [r - 0.3 * b, -d + 0.3 * b],
      [r, -d + b],
      [r, d - b],
      [r - 0.3 * b, d - 0.3 * b],
      [r - b, d],
      [0, d],
    ].map(([x, y]) => new Vector2(x, y)),
    48,
  ).rotateX(Math.PI / 2);
}

export function equipment(o: Appearance, { add, oval, tube, block }: Tools) {
  if (o.radio) {
    // Sit on the outer curls rather than burying the ear cups under them.
    const width =
      o.style === 'afro'
        ? 108 + (o.size - 1) * 56
        : o.style === 'bob'
          ? 84
          : 71;
    for (const s of sides) {
      const x = s * width;
      const z = o.style === 'afro' ? 4 : -6;
      const cup = (
        colour: string,
        offset: number,
        radius: number,
        depth: number,
      ) => {
        const piece = add(
          disc(radius, depth),
          colour,
          [x + s * offset, 352, z],
          0.046,
        );
        piece.rotation.y = (s * Math.PI) / 2;
        piece.name = 'headphone';
      };
      cup(rubber, -3, 30, 23);
      cup(metal, 9, 28, 10);
      cup(rubber, 16, 23, 8);
      cup(o.accent, 21, 16, 7);
      block([x, 352, z], 22);
      tube(
        rubber,
        5,
        [x, 356, z - 15],
        [s * width * 0.83, 376, -46],
        [s * 40, 399, -56],
        [0, 406, -56],
      );
      if (s < 0) {
        const tip = o.style === 'pigtails' ? 49 : z - 15;
        tube(
          metal,
          3,
          [x - 13, 364, z - 6],
          [x - 21, 414, z + (tip - z) * 0.7],
          [x - 30, 447, tip],
        );
        oval(o.accent, [x - 30, 447, tip], 7.7);
      }
    }
  }

  if (o.eyewear === 2) {
    // The goggles park above the eyes, angled up on the fringe.
    const depth =
      o.style === 'afro'
        ? 91 + (o.size - 1) * 24
        : o.style === 'shaggy'
          ? 78
          : 68;
    const y = o.style === 'afro' ? 448 : 440;
    tube(rubber, 5, [-17, y, depth], [0, y + 4, depth + 5], [17, y, depth]);
    for (const s of sides) {
      const x = s * 29;
      tube(
        rubber,
        6,
        [x, y, depth - 3],
        [s * 57, y - 4, depth - 17],
        [s * 70, y - 16, 11],
        [s * 51, y - 24, -39],
        [0, y - 24, -60],
      );
      const lens = (
        geo: BufferGeometry,
        col: string,
        d: number,
        gloss: number,
      ) => {
        const piece = add(
          geo,
          col,
          [x + s * d * 0.27, y + d * 0.29, depth + d],
          gloss,
        );
        piece.rotation.set(-0.29, s * 0.28, 0, 'YXZ');
        piece.name = 'goggle';
      };
      lens(disc(25, 20), rubber, -5, 0.04);
      lens(new TorusGeometry(21, 4.6, 16, 56), o.accent, 6, 0.06);
      const glass = new LatheGeometry(
        [18, 15, 11, 6, 0].map((r) => new Vector2(r, 4 - 0.012 * r * r)),
        48,
      ).rotateX(Math.PI / 2);
      lens(glass, '#34444d', 5.5, 0.18);
      block([x, y, depth - 2], 20);
    }
  }
  const wire = o.eyewear === 3;
  if (!wire && o.eyewear !== 1) return;
  // Round the corners and bend the wire back to meet the hinges.
  function rectangle() {
    const points = Array.from({ length: 64 }, (_, i) => {
      const a = (i * Math.PI) / 32;
      const corner = (v: number) => Math.sign(v) * Math.sqrt(Math.abs(v));
      const x = corner(Math.cos(a));
      return new Vector3(x, 0.92 * corner(Math.sin(a)), 0.18 * (1 - x * x));
    });
    return new TubeGeometry(
      new CatmullRomCurve3(points, true),
      96,
      0.046,
      10,
      true,
    );
  }

  const frames = sides.map((s) => {
    const rim = add(
      wire ? rectangle() : new TorusGeometry(1, 0.094, 16, 64),
      rubber,
      [0, 0, 0],
      0.055,
    );
    rim.name = 'glasses';
    const stem = tube(
      rubber,
      wire ? 1.45 : 2.6,
      [0, 0, 0],
      [s * 7, 0, -12],
      [s * 7, -2, -40],
      [0, -8, -65],
    );
    stem.name = 'arm-frame';
    // Move the whole arm, including its round ends, with the hinge.
    const arm = new Group();
    rim.parent!.add(arm);
    arm.add(stem, stem.start, stem.cap);
    return { s, rim, arm };
  });
  const bridge = oval(rubber, [0, 370, 74], 1, 2.6, 2.6);
  bridge.name = 'glasses';
  if (wire) {
    bridge.scale.y = bridge.scale.z = 1.5;
    bridge.position.y = 375;
  }
  return (fit: ReturnType<typeof proportions>) => {
    const rise = 3.2 + 3 * fit.fun;
    const radius = Math.min((wire ? 35 : 31.5) * fit.eyes, fit.spacing - 3);
    const gap = fit.spacing - radius;
    const depth = (wire ? 77 : 72) + 5 * (fit.eyes - 1);
    bridge.position.z = depth;
    bridge.scale.x = Math.hypot(gap, rise) + 2;
    bridge.rotation.z = Math.atan2(rise, gap);
    for (const { s, rim, arm } of frames) {
      const y = (wire ? 372 : 370) + s * rise;
      rim.scale.setScalar(radius);
      rim.position.set(s * fit.spacing, y, depth);
      arm.position.set(s * (fit.spacing + radius), y, depth);
    }
  };
}
