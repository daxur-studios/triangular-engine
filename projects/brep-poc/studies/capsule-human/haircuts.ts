import { SphereGeometry, Vector3 } from 'three';
import type { Appearance } from './looks.ts';

type Point = [number, number, number];
const { sin, cos, PI } = Math;

// Shape a section around the skull, from the crown down to a soft, blunt
// edge. Squaring off the ends separately from the width keeps the cut crisp.
export function bob(o: Appearance) {
  const [base, , light, , , shade] = o.palette;
  const sections = [];
  const fullness = (o.size - 1) * 4;
  for (const fringe of [false, true]) {
    const count = fringe ? 5 : 15;
    const span = fringe ? 2.46 : 2 * PI - 2.46;
    for (let i = 0; i < count; i++) {
      const a = (fringe ? 0 : PI) + span * ((i + 0.5) / count - 0.5);
      const wave = sin(3.6 * i + 0.7);
      const geo = new SphereGeometry(1, 28, 48);
      const p = geo.getAttribute('position');
      // Keep the hem clear of the pack as the head tips back.
      const end = fringe
        ? 411 + 1.6 * wave
        : 320 - 0.36 * o.angle + 2 * wave + 18 * Math.max(0, -cos(a));
      const crown = 469 + 6 * fullness;
      const point = (u: number, across: number, out: number): Point => {
        const t = Math.min(1, u * (fringe ? 1 : 1.85));
        const angle = a + (fringe ? 0.15 : 0.08) * (1 - t) + 0.02 * wave * t;
        const bend = 1.51 * t;
        const drop = fringe ? 0 : Math.max(0, (u - 1 / 1.85) / (1 - 1 / 1.85));
        const y =
          end +
          (crown - end) *
            (1 - drop) *
            (fringe ? cos((t * PI) / 2) : 1 - 0.46 * (1 - cos((t * PI) / 2)));
        const radius =
          (fringe ? 67 : 72 + 3 * fullness) * sin(bend) +
          (14 + 7 * fullness) * drop ** 1.6;
        const w = across * (3 + ((radius * span) / count) * 0.57);
        const depth = (fringe ? 11 : 13) * out;
        const r = radius + depth * sin(bend);
        return [
          r * sin(angle) + w * cos(angle),
          y + depth * cos(bend),
          r * cos(angle) - w * sin(angle) - 3,
        ];
      };
      for (let k = 0; k < p.count; k++) {
        const y = p.getY(k);
        const u = (1 - Math.sign(y) * Math.abs(y) ** 0.6) / 2;
        const scale = Math.max(1e-12, 1 - y * y) ** -0.36;
        const shape = (v: number) => Math.sign(v) * Math.abs(v * scale) ** 0.73;
        p.setXYZ(k, ...point(u, shape(p.getX(k)), shape(p.getZ(k))));
      }
      geo.computeVertexNormals();
      sections.push({
        fringe,
        geo,
        colour: i % 4 === 2 ? light : i % 3 ? base : shade,
        shadow: point(0.86, 0, 0),
      });
    }
  }
  return sections;
}

// A shallow spiral folds into each curl. The poles point out from the
// scalp, so a curl still reads as a roll when seen from above or behind.
function curl(phase: number) {
  const geo = new SphereGeometry(1, 40, 28);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const d = Math.hypot(x, z);
    const twist = Math.atan2(z, x) + phase + 7 * d;
    const groove = (0.5 + 0.5 * cos(twist)) ** 4;
    const fold =
      1 -
      Math.max(0, y) *
        (0.17 * Math.exp(-22 * d * d) + 0.16 * groove * Math.min(1, 5 * d));
    p.setXYZ(i, x * fold, y * fold, z * fold);
  }
  geo.computeVertexNormals();
  return geo;
}

export function afro(o: Appearance) {
  const [base, , light, , upper, lower] = o.palette;
  const curls = [];
  const lift = o.angle * (o.angle < 0 ? 0.13 : 0.28);
  const spread = (o.size - 1) * 4;
  // Count, distance from axis, height, front opening (half-angle).
  const rows = [
    [9, 82, 324, 1.48],
    [10, 90, 361, 1.39],
    [11, 87, 398, 1.34],
    [15, 79, 440, 0],
    [12, 61, 466, 0],
    [7, 35, 485, 0],
    [1, 0, 493, 0],
  ];
  for (const [j, [count, r, h, gap]] of rows.entries()) {
    for (let i = 0; i < count; i++) {
      const n = i + j * 17;
      const wave = sin(83.2 * n + 0.5);
      const a = gap
        ? gap + (2 * (PI - gap) * i) / (count - 1)
        : (2 * PI * (i + 0.42 * j)) / count;
      const width = r * (1 + 0.115 * spread) + 6 * wave;
      const front = Math.max(0, cos(a));
      const y =
        h +
        (j < 2 ? (j === 0 ? 21 : 10) * Math.max(0, -cos(a)) : 0) +
        7 * cos(73 * n) +
        lift * (1 - front * 0.8 + Math.max(0, j - 3) * 0.34) +
        spread * (h - 405) * 0.13;
      const centre: Point = [width * sin(a), y, width * cos(a) - 10];
      const radius = (24 + 3 * sin(11.3 * n)) * (1 + 0.14 * spread);
      const axis = new Vector3(
        sin(a + wave),
        (h - 401) / 90 + 0.48 * sin(n),
        cos(a + wave) + 0.38 * cos(n),
      ).normalize();
      curls.push({
        geo: curl(n * 3.7),
        centre,
        radius,
        axis,
        colour: [base, upper, lower, base, light][n % 5],
      });
    }
  }
  return curls;
}
