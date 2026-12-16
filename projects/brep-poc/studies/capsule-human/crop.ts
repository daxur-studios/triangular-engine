import { BufferGeometry, LatheGeometry, Mesh, Vector2 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Appearance } from './looks.ts';

type Point = [number, number, number];
type Tools = {
  add: (g: BufferGeometry, col: string, p: Point, gloss?: number) => Mesh;
  tube: (col: string, r: number, ...path: Point[]) => Mesh;
  lock: (col: string, r: number, ...path: Point[]) => void;
  scalp: (col: string, p: Point, x: number, y: number, z: number) => void;
  oval: (col: string, p: Point, x: number, y: number, z: number) => Mesh;
  block: (p: Point, r: number) => void;
};

export function crop(
  o: Appearance,
  { add, oval, scalp, lock, block, tube }: Tools,
) {
  const [hair, dark, light, base, upper, lower] = o.palette;
  scalp(base, [0, 409, -7], 66, 58, 63);
  scalp(dark, [0, 385, -33], 62, 53, 36);
  for (let i = -6; i <= 6; i++) {
    const a = i * 0.267;
    const polar = (radius: number, y: number, turn = 0): Point => [
      radius * Math.sin(a + turn),
      y,
      -radius * Math.cos(a + turn) - 3,
    ];
    const end = 332 + 32 * (i / 6) ** 4 + 3 * Math.cos(4 * i);
    lock(
      i % 2 ? base : hair,
      11,
      polar(48, 425, -0.17),
      polar(62, 398, -0.08),
      polar(62, end + 19),
      polar(56, end, 0.06),
    );
  }
  for (const s of [-1, 1]) {
    lock(
      hair,
      9,
      [s * 39, 430, 28],
      [s * 58, 405, 29],
      [s * 62, 383, 21],
      [s * 60, 359, 19],
    );
    lock(
      base,
      11,
      [s * 25, 434, 32],
      [s * 51, 419, 33],
      [s * 64, 395, 23],
      [s * 66, 374, 12],
    );
  }
  // Only the loose tips project past the band. Keep their roots inside the cap.
  const sweep = (o.angle - 12) * 0.42;
  if (!o.cap) {
    for (let i = -3; i <= 3; i++) {
      const x = 16 * i,
        drop = i * i * 2.3,
        rise = (o.size - 1) * 49;
      lock(
        i % 2 ? lower : upper,
        16 * o.size,
        [x, 419, -48],
        [x - 9, 452 - drop, -28],
        [x + 3, 464 - drop + rise, 8],
        [x + 14 + sweep, 457 - drop + rise, 38],
      );
    }
    lock(
      light,
      10,
      [0, 447, 6],
      [2, 465, 16],
      [10, 478, 21],
      [6 + sweep, 485 + o.lift * 0.4, 20],
    );
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * 15,
      d = i * i * 1.85;
    const lift = o.cap ? 0 : (o.size - 1) * 38;
    const y = (o.cap ? 435 : 459 + lift + 4 * Math.sin(3.8 * i)) - d * 0.54;
    const tip = Math.max(
      410,
      416 + 5 * Math.sin(4 * i) + 4 * Math.cos(3 * i) - Math.abs(i) * 1.7,
    );
    lock(
      [lower, upper, lower, upper, light, upper, lower][i + 3],
      (o.cap ? 9 : 13) * o.size,
      [x - 7, 427 - d * 0.5, 28],
      [x - 5, y, 45 - d],
      [x + 5, y - 10, (o.cap ? 55 : 59) - d],
      [x + (i < -1 ? -4 : 11) + sweep, tip, 60 - d],
    );
  }
  if (!o.cap) return;
  const cloth = '#242329',
    stitch = '#343238';
  const rows = [
    [0, -2],
    [68, -2],
    [72, -1],
    [74, 2],
    [74, 15],
    [72, 29],
    [67, 43],
    [58, 55],
    [44, 64],
    [26, 69],
    [0, 71],
  ];
  const crown = add(
    new LatheGeometry(
      rows.map(([r, h]) => new Vector2(r, h)),
      96,
    ),
    cloth,
    [0, 418, -3],
    0.014,
  );
  crown.name = 'cap';
  crown.rotation.x = -0.23;
  function onHat(x: number, y: number, z: number): Point {
    return [
      x,
      418 + y * Math.cos(0.23) + z * Math.sin(0.23),
      -3 + z * Math.cos(0.23) - y * Math.sin(0.23),
    ];
  }
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) * Math.PI) / 3;
    tube(
      stitch,
      0.65,
      ...rows
        .slice(3)
        .map(([r, h]) => onHat(r * Math.sin(a), h, r * Math.cos(a))),
    );
  }
  oval(stitch, onHat(0, 71, 0), 6, 3.6, 6);
  const bill = new RoundedBoxGeometry(144, 8, 86, 12, 4);
  const p = bill.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      u = x / 72,
      v = (p.getZ(i) + 43) / 86;
    p.setXYZ(
      i,
      x * (1 - 0.1 * v * v),
      p.getY(i) - 15 * u * u + 13 * v,
      86 * v - 24 * u ** 4 * v,
    );
  }
  bill.computeVertexNormals();
  add(bill, cloth, [0, 431, 37], 0.017).name = 'brim';
  for (const s of [-1, 0, 1]) block([s * 43, 432, 72], 12);
}
