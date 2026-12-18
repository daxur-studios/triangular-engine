import { BufferGeometry, LatheGeometry, Mesh, Vector2 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Appearance } from './looks.ts';

type Point = [number, number, number];
type Tools = {
  add: (g: BufferGeometry, col: string, p: Point, gloss?: number) => Mesh;
  tube: (col: string, r: number, ...path: Point[]) => Mesh;
  lock: (col: string, r: number, ...path: Point[]) => void;
  oval: (col: string, p: Point, x: number, y: number, z: number) => Mesh;
  block: (p: Point, r: number) => void;
};

export function crop(
  o: Appearance,
  { add, oval, lock, block, tube }: Tools,
) {
  const [hair, , light, , upper, lower] = o.palette;
  // The short sides follow the face loft. Bury the longer locks at the
  // crown, drawing the outer ones in so their roots blend into the taper.
  const sweep = (o.angle - 12) * 0.42;
  if (!o.cap) {
    const rise = (o.size - 1) * 49;
    for (let i = -3; i <= 3; i++) {
      const x = 14 * i,
        drop = i * i * 2.05 + 3 * Math.sin(i * 4);
      lock(
        Math.abs(i) === 3 ? lower : i % 2 ? upper : light,
        (16 - Math.abs(i)) * o.size,
        [x * 0.78, 408, -40],
        [x - 4, 445 - drop, -32],
        [x + 3, 463 - drop + rise, 5],
        [
          x + (13 + sweep) * (1 - Math.abs(i) / 4),
          450 - drop + rise,
          40 - drop * 0.6,
        ],
      );
    }
    lock(
      light,
      11 * o.size,
      [-10, 445, 6],
      [-2, 465 + rise, 18],
      [12 + sweep * 0.4, 476 + rise, 24],
      [32 + sweep * 0.6, 478 + rise, 18],
    );
  }
  // Only the loose tips project past the band. Keep their roots inside the cap.
  for (let i = -3; i <= 3; i++) {
    const x = i * 15,
      d = i * i * 1.85;
    const lift = o.cap ? 0 : (o.size - 1) * 38;
    const y = (o.cap ? 435 : 459 + lift + 4 * Math.sin(3.8 * i)) - d * 0.54;
    const tip = Math.max(
      411,
      420 + 7 * Math.sin(4 * i) + 4 * Math.cos(3 * i) - Math.abs(i) * 1.7,
    );
    lock(
      [hair, lower, upper, upper, light, upper, lower][i + 3],
      (o.cap ? 9 : 12.5 - Math.abs(i) * 0.7) * o.size,
      [x - 7, 427 - d * 0.5, 28],
      [x - 6, y, 45 - d],
      [x + 1, y - 10, (o.cap ? 55 : 59) - d],
      [x + (i < -1 ? -4 : 12) + sweep * (1 - Math.abs(i) / 4), tip, 60 - d],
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
      p.getY(i) - 15 * u * u + 13 * v + 6 * (1 - v),
      86 * v - 24 * u ** 4,
    );
  }
  bill.computeVertexNormals();
  add(bill, cloth, [0, 431, 37], 0.017).name = 'brim';
  for (const s of [-1, 0, 1]) block([s * 43, 432, 72], 12);
}
